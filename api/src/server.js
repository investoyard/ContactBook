import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { authRouter, requireUser } from './auth.js';
import { syncRouter } from './sync.js';
import { attachmentsRouter } from './attachments.js';
import { prisma } from './db.js';
import { settingsRouter } from './settings.js';
import { pushRouter, startReminderJob } from './push.js';
import { exportRouter } from './export.js';
import { teamRouter } from './team.js';
import { importRouter } from './import.js';
import { adminRouter } from './admin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const NM = path.join(ROOT, 'node_modules');
const WEB_DIST = path.resolve(ROOT, '..', 'web', 'dist');
// Under IIS the module picks the port: ASP.NET Core Module V2 (this server) passes ASPNETCORE_PORT,
// HttpPlatformHandler passes HTTP_PLATFORM_PORT. Same order as ENTRYWEB.
const PORT = Number(process.env.HTTP_PLATFORM_PORT || process.env.ASPNETCORE_PORT || process.env.PORT || 4100);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback'); // behind IIS reverse proxy

// IIS (ASP.NET Core Module) forwards the client address as "ip:port" in X-Forwarded-For, and the port changes on
// every request. Strip it so per-IP limits (login lockout, sign-up limit, admin lockout) see one stable address.
export function stripPort(ip = '') {
  const v4 = ip.match(/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/);
  if (v4) return v4[1];
  const v6 = ip.match(/^\[([^\]]+)\]:\d+$/);
  if (v6) return v6[1];
  return ip.replace(/^::ffff:/, '');
}
app.use((req, _res, next) => {
  Object.defineProperty(req, 'ip', { value: stripPort(req.ip), configurable: true, enumerable: true });
  next();
});

app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});

// API
app.get('/api/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false });
  }
});
app.use('/api/auth', authRouter);
app.use('/api/sync', requireUser, syncRouter);
app.use('/api/attachments', requireUser, attachmentsRouter);
app.use('/api/settings', requireUser, settingsRouter);
app.use('/api/push', requireUser, pushRouter);
app.use('/api/export', requireUser, exportRouter);
app.use('/api/team', requireUser, teamRouter);
app.use('/api/import', requireUser, importRouter);
app.use('/api/admin', adminRouter); // own login (ADMIN_PASSWORD), not a user session
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// OCR (Tesseract) + PDF reader, served from this server — same setup as ENTRYWEB, no outside CDN.
const vendor = (urlPath, dir) =>
  app.use(urlPath, express.static(dir, {
    maxAge: '30d',
    setHeaders: (res, p) => {
      if (p.endsWith('.wasm')) res.type('application/wasm');
    },
  }));
vendor('/vendor/tesseract', path.join(NM, 'tesseract.js', 'dist'));
vendor('/vendor/tesseract-core', path.join(NM, 'tesseract.js-core'));
// English + Gujarati + Hindi language data, all served under one path (static falls through to the next folder)
for (const lang of ['eng', 'guj', 'hin']) vendor('/vendor/tessdata', path.join(NM, '@tesseract.js-data', lang, '4.0.0_best_int'));
vendor('/vendor/pdfjs', path.join(NM, 'pdfjs-dist', 'legacy', 'build'));
vendor('/vendor/pdfjs-fonts', path.join(NM, 'pdfjs-dist', 'standard_fonts'));
vendor('/vendor/pdfjs-wasm', path.join(NM, 'pdfjs-dist', 'wasm')); // decoders for scanned PDFs

// Built PWA (production). In development Vite serves the app and proxies /api and /vendor here.
if (fs.existsSync(WEB_DIST)) {
  app.use(express.static(WEB_DIST, {
    index: false,
    setHeaders: (res, p) => {
      if (p.endsWith('sw.js') || p.endsWith('index.html') || p.endsWith('.webmanifest')) res.setHeader('Cache-Control', 'no-cache');
      else if (p.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    },
  }));
  app.get('/{*splat}', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(WEB_DIST, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`ContactBook API on http://127.0.0.1:${PORT}`);
  startReminderJob();
});
