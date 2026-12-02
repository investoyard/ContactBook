<#
  Publishes an update of ContactBook to the live IIS site (https://contacts.finwave.co).

  The IIS site runs straight from this repo (site folder = D:\Claude\ContactBook\deploy), so publishing means:
    Stage 1 (site stays online)  : optional git pull, install web packages, type-check, build the app into web\dist-next.
                                    If anything fails here, nothing on the live site has changed.
    Stage 2 (short maintenance)  : put deploy\app_offline.htm (IIS stops Node and shows "Updating..."),
                                    install API packages, apply database migrations, regenerate Prisma,
                                    swap web\dist-next -> web\dist, remove app_offline.htm, health-check.
                                    On failure the previous web\dist is restored and the site is brought back.

  Usage (PowerShell, in D:\Claude\ContactBook):
    .\deploy\publish.ps1                 # publish what is in this folder now
    .\deploy\publish.ps1 -Pull           # git pull first (fast-forward only), then publish
    .\deploy\publish.ps1 -BuildOnly      # stage 1 only: check that it builds, no downtime
    .\deploy\publish.ps1 -SkipInstall    # skip npm install (nothing in package.json changed)

  If PowerShell blocks scripts:  powershell -ExecutionPolicy Bypass -File .\deploy\publish.ps1
#>
param(
  [switch]$Pull,
  [switch]$BuildOnly,
  [switch]$SkipInstall,
  [string]$SiteHost = 'contacts.finwave.co'
)

$ErrorActionPreference = 'Stop'
$root    = Split-Path $PSScriptRoot -Parent
$api     = Join-Path $root 'api'
$web     = Join-Path $root 'web'
$deploy  = $PSScriptRoot
$offline = Join-Path $deploy 'app_offline.htm'
$dist    = Join-Path $web 'dist'
$next    = Join-Path $web 'dist-next'
$prev    = Join-Path $web 'dist-prev'
$started = Get-Date

function Step($text) { Write-Host "`n==> $text" -ForegroundColor Cyan }
function Ok($text)   { Write-Host "    $text" -ForegroundColor Green }
function Run($what, [scriptblock]$cmd, [int]$tries = 1) {
  for ($i = 1; $i -le $tries; $i++) {
    & $cmd
    if ($LASTEXITCODE -eq 0) { return }
    if ($i -lt $tries) {
      Write-Host "    $what failed (exit code $LASTEXITCODE) - a file may still be in use, retrying in 5 s ($i/$tries)" -ForegroundColor Yellow
      Start-Sleep -Seconds 5
    }
  }
  throw "$what failed (exit code $LASTEXITCODE)"
}

function Get-Health {
  & curl.exe -s --max-time 5 --resolve "${SiteHost}:443:127.0.0.1" "https://$SiteHost/api/health"
}

# Finds the Node process IIS started for this site (matched by our server.js path).
# Only works when run as Administrator: IIS runs Node under its app-pool account, whose command line
# normal users can't read. Without admin rights the script relies on the health check + retries instead.
function Get-SiteNode {
  $serverJs = (Join-Path $api 'src\server.js').ToLower()
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine.ToLower().Contains($serverJs) }
}

if (-not (Test-Path (Join-Path $api '.env'))) { throw "api\.env is missing. Copy api\.env.example to api\.env and fill it in first." }

# ---------------- Stage 1: build while the site stays online ----------------
Step 'Stage 1 - build (site stays online)'

if ($Pull) {
  Step 'git pull'
  Run 'git pull' { git -C $root pull --ff-only }
}
$commit = git -C $root log -1 --format='%h %s'
$dirty  = git -C $root status --porcelain
Ok "Commit: $commit"
if ($dirty) { Write-Host '    Note: there are uncommitted changes; they will be published too.' -ForegroundColor Yellow }

Push-Location $web
try {
  if (-not $SkipInstall) {
    Step 'Install web packages'
    Run 'npm install (web)' { npm install --no-audit --no-fund --loglevel=error }
  }
  Step 'Type-check and build the app'
  if (Test-Path $next) { Remove-Item $next -Recurse -Force }
  Run 'TypeScript check' { npx tsc -b }
  Run 'Vite build' { npx vite build --outDir dist-next --emptyOutDir --logLevel warn }
  if (-not (Test-Path (Join-Path $next 'index.html'))) { throw 'Build did not produce dist-next\index.html' }
  Ok 'Build ready in web\dist-next'
} finally {
  Pop-Location
}

if ($BuildOnly) {
  Remove-Item $next -Recurse -Force
  Ok 'BuildOnly: build succeeded. Nothing was changed on the live site.'
  exit 0
}

# ---------------- Stage 2: short maintenance window ----------------
Step 'Stage 2 - update (site shows "Updating..." for a moment)'
$swapped = $false
try {
  @'
<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="15"><title>ContactBook - updating</title>
<style>body{font-family:'Segoe UI',system-ui,sans-serif;background:#f6f5fb;color:#334155;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;text-align:center}
.b{background:#fff;border-radius:20px;padding:32px 28px;box-shadow:0 1px 2px rgba(16,24,40,.06)}h1{font-size:20px;color:#0f172a;margin:0 0 6px}p{margin:0;font-size:15px}</style></head>
<body><div class="b"><h1>ContactBook is updating</h1><p>Back in a minute. This page refreshes by itself.</p></div></body></html>
'@ | Set-Content -Path $offline -Encoding UTF8
  Ok 'app_offline.htm placed - IIS is stopping Node'

  # Wait for IIS to stop Node (it holds the Prisma engine file, which npm/prisma need to replace).
  # 1) the site starts answering with the maintenance page instead of the API
  $deadline = (Get-Date).AddSeconds(30)
  while (((Get-Health) -match '"ok":\s*true') -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }
  # 2) give Node a moment to exit; when run as Administrator we can also see and wait for the process itself
  Start-Sleep -Seconds 3
  while ((Get-SiteNode) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }
  $left = Get-SiteNode
  if ($left) {
    Write-Host '    Node did not stop by itself; stopping it.' -ForegroundColor Yellow
    $left | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Seconds 1
  }
  Ok 'Node stopped'

  Push-Location $api
  try {
    if (-not $SkipInstall) {
      Step 'Install API packages'
      Run 'npm install (api)' { npm install --no-audit --no-fund --loglevel=error } 3
    }
    Step 'Database migrations'
    Run 'prisma migrate deploy' { npx prisma migrate deploy }
    Run 'prisma generate' { npx prisma generate } 3
  } finally {
    Pop-Location
  }

  Step 'Switch to the new app build'
  if (Test-Path $prev) { Remove-Item $prev -Recurse -Force }
  if (Test-Path $dist) { Rename-Item $dist 'dist-prev' }
  Rename-Item $next 'dist'
  $swapped = $true
  Ok 'web\dist updated (previous build kept in web\dist-prev)'
}
catch {
  Write-Host "`nUPDATE FAILED: $($_.Exception.Message)" -ForegroundColor Red
  if ($swapped -or ((-not (Test-Path $dist)) -and (Test-Path $prev))) {
    if (Test-Path $dist) { Remove-Item $dist -Recurse -Force }
    Rename-Item $prev 'dist'
    Write-Host '    Previous app build restored.' -ForegroundColor Yellow
  }
  if (Test-Path $offline) { Remove-Item $offline -Force }
  Write-Host '    Site brought back online. Check the error above (database migrations may need attention).' -ForegroundColor Yellow
  exit 1
}

Remove-Item $offline -Force
Ok 'app_offline.htm removed - IIS starts Node on the next request'

# ---------------- Health check ----------------
Step "Health check https://$SiteHost/api/health"
# This server can't reach its own public IP (router NAT), so connect to IIS locally with the real host name and certificate.
$healthy = $false
for ($i = 0; $i -lt 30 -and -not $healthy; $i++) {
  $out = Get-Health
  if ($out -match '"ok":\s*true') { $healthy = $true } else { Start-Sleep -Seconds 2 }
}
if (-not $healthy) {
  Write-Host '    Health check did not pass within 60 seconds. Look at the newest file in deploy\logs\.' -ForegroundColor Red
  exit 1
}
$page = & curl.exe -s -o NUL -w '%{http_code}' --resolve "${SiteHost}:443:127.0.0.1" "https://$SiteHost/"
Ok "API healthy, home page HTTP $page"

$secs = [int]((Get-Date) - $started).TotalSeconds
Write-Host "`nPublished $commit in $secs s." -ForegroundColor Green
Write-Host 'Phones pick up the new version automatically the next time the app is opened.'
