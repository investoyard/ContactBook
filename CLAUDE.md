# ContactBook — notes for Claude

Mobile-first, offline-first PWA for business owners ("Sir" — several of them) to manage business relations, events (birthdays, weddings,
besnu…), gifts/shagun and reminders. Light theme, purple brand (`brand-600 #7c3aed`). Users are in India
(Gujarat): dates shown `dd-MM-yyyy`, timezone Asia/Kolkata, ₹ amounts, Gujarati/Hindi text appears in data.

Live: **https://contacts.finwave.co** · Repo: https://github.com/investoyard/ContactBook (branch `main`)

## Layout
```
api/      Node 24 + Express 5 (ESM, plain JS) + Prisma 6 → PostgreSQL. Also serves web/dist and /vendor (OCR files).
  src/server.js       app wiring, security headers, /vendor static, SPA fallback
  src/auth.js         login/register/me/password/delete-account/recovery-key/recover (open registration, 5 sign-ups per IP per hour); requireUser sets req.user, req.bookId, req.isOwner; requireOwner
  src/sync.js         GET/POST /api/sync — offline sync of contacts, events, gifts, attachment links
  src/attachments.js  photo uploads (magic-byte check, 10 MB) → api/data/uploads/<bookId>/<id>.<ext>
  src/push.js         web-push subscribe/test + reminder job (every minute, per book, reminder_log de-dupe)
  src/settings.js     per-book settings (WhatsApp templates, reminder time/days); PUT is owner-only
  src/team.js         owner adds/resets/removes assistants
  src/admin.js        /api/admin — admin screen API: own login (ADMIN_PASSWORD in .env, cookie cb_admin, 8 h,
                      5 wrong tries → 15 min lock), stats, list owners+teams, reset password, disable/enable, delete; audit lines in Node log
  src/recovery.js     recovery-key generate/hash/check (bcrypt, 12 chars, no 0/O/1/I/L)
  scripts/reset-password.js  admin reset: temp password + must_change_password (npm --prefix api run reset-password -- <mobile>)
  src/export.js       Excel exports (SheetJS)   src/import.js  Excel/CSV → rows for the import screen
  prisma/schema.prisma + migrations/
web/      React 19 + Vite 8 + TypeScript + Tailwind 4 + vite-plugin-pwa; Dexie (IndexedDB) local DB.
  src/lib/db.ts       local tables + types       src/lib/sync.ts   push/pull engine (outbox, last-write-wins)
  src/lib/repo.ts     ALL writes go here (save local → queue in outbox → requestSync)
  src/lib/ocr.ts      Tesseract.js worker (eng / eng+guj / eng+hin), PDF.js; files from /vendor
  src/lib/cardParser.ts, inviteParser.ts   rule-based OCR text → fields (English + Gujarati + Hindi)
  src/lib/importer.ts vCard / phone picker / Excel rows → contacts      src/lib/wish.ts  WhatsApp templates
  src/pages/Admin.tsx admin screen at /admin (lazy-loaded, rendered before the user login gate in App.tsx)
  src/pages/*         screens        src/components/*  shared UI (ui.tsx has Sheet, Confirm, PageHeader…)
  public/push-sw.js   push + notificationclick handlers (importScripts into the Workbox SW)
deploy/   web.config (IIS) and publish.ps1 (deploy updates)
```

## Commands
```powershell
npm --prefix api run dev          # API on http://127.0.0.1:4100 (node --watch, reads api/.env)
npm --prefix web run dev          # Vite on http://localhost:5180, proxies /api and /vendor to :4100
cd web; npx tsc -b                # type-check (no test suite; verify in the browser)
cd api; npx prisma migrate dev --name <change>   # new migration (uses contactbook_shadow DB)
.\deploy\publish.ps1 [-Pull] [-BuildOnly] [-SkipInstall]   # deploy to the live site (see below)
```
`.claude/launch.json` has `api` and `web` preview configs.

## Hosting & deploy (this Windows Server)
- IIS site physical path = `D:\Claude\ContactBook\deploy`; the site runs **straight from this repo folder**.
- This server has **ASP.NET Core Module V2 only — no HttpPlatformHandler**. `web.config` uses `aspNetCore`
  (outofprocess); Node gets its port from `ASPNETCORE_PORT`. Node logs: `deploy/logs/`.
- **Publish updates with `deploy\publish.ps1`**: builds into `web/dist-next` while online, then drops
  `deploy/app_offline.htm` (IIS stops Node), runs `npm install`, `prisma migrate deploy` + `generate`,
  swaps `dist-next → dist` (keeps `dist-prev`), removes app_offline, health-checks. Restores the old build on failure.
  `-BuildOnly` = safe check, no downtime.
- The server **can't reach its own public IP** (NAT). Test with
  `curl.exe --resolve contacts.finwave.co:443:127.0.0.1 https://contacts.finwave.co/api/health`.
- Running the dev API while IIS also runs Node means **two reminder jobs** — stop the dev server when done.
- IIS forwards the client as `ip:port` (port changes per request). `server.js` strips the port (`stripPort`) so per-IP
  limits work; before v1.6.0 every login/sign-up/admin lockout was silently ineffective because of this.
- IIS rejects body-less POSTs without `Content-Length` (HTTP 411). Browsers send it; with curl use `--data ''`, not `-X POST`.
- **IIS / DNS / SSL changes are done by the user.** Give them steps; don't change IIS config yourself.
- SSL: wildcard `*.finwave.co` (Sectigo), renewed to **21 May 2027**.

## Database
- Shared portable PostgreSQL 16 on `127.0.0.1:5433` (it belongs to the Investoyard project, service
  `investoyard-postgres`). ContactBook has its own DB `contactbook` + role `contactbook_app`, plus
  `contactbook_shadow` for `migrate dev`. Superuser psql: `D:\Investoyard\.tools\pgsql\bin\psql.exe -h 127.0.0.1 -p 5433 -U postgres -w`.
- **Stop the API before `prisma generate`/`migrate dev`** — on Windows the running Node locks the Prisma engine (EPERM).
- Secrets live only in `api/.env` (DATABASE_URL, JWT_SECRET, VAPID keys, ADMIN_PASSWORD, COOKIE_SECURE=true in production). Never commit it.

## Data model rules (easy to break)
- **Anyone can register** (user's decision, 2026-12-02). Each registered account is an owner with its own private
  book; owners never see each other's data.
- **Delete account** (More screen and login page): mobile + password + typing DELETE. Owner → `deleteBook()` erases
  every row of the book, the photo folder `api/data/uploads/<ownerId>`, settings, push subscriptions and team logins.
  Assistant → only their login. Any new table holding book data must be added to `deleteBook()` in auth.js.
- **Forgot password** (owners): recovery key, chosen by the user 2026-12-02 (free, no SMS/OTP). Key shown once at
  sign-up / after recovery / from More → Password recovery; only `users.recovery_hash` is stored. `/api/auth/recover`
  (mobile + key + new password) logs in and issues a NEW key. Lost key → admin runs `reset-password` → user must set a
  new password on next login (`must_change_password`). Assistants are reset by their owner (Team).
- **Admin screen** `https://contacts.finwave.co/admin` (user asked for URL + password from .env, 2026-12-02).
  `ADMIN_PASSWORD` in api/.env (≥12 chars, empty = switched off; changing it logs out admin sessions; needs a restart/publish).
  `users.disabled_at`: disabled owner blocks their assistants too (checked in requireUser, login, recover).
  `users.last_seen_at` updated by requireUser at most every 10 min.
- **Book = owner's user id.** Assistants have `users.owner_id`; every data row's `user_id` is the *owner's* id
  (`req.bookId`), never `req.user.id`. Exceptions: push subscriptions and password are per person.
- Rows use **client-generated UUIDs**. `updatedAt` = client edit time (last-write-wins); `syncedAt` = server time
  (used by `?since=` pulls); deletes are **soft** (`deletedAt`). Server sets `updatedBy` = editor.
- New synced fields: add to Prisma model, `clean*`/`out*` in `sync.js`, the type in `web/src/lib/db.ts`, and Dexie
  version bump if indexed.
- Dates are `YYYY-MM-DD` strings. **Year `1904` = year unknown** (imported birthdays): `fmtDate` hides it,
  `yearsCount` returns null, push.js skips the "Nth".
- Yearly events: `nextOccurrence()` (web `dates.ts`, api `push.js`) rolls forward; Feb 29 → Feb 28.
- Settings (templates, reminders) are per book and **owner-only**; the client drops a pending change on 403.
- Changing/resetting a password invalidates other sessions (JWT carries a hash of the password hash).

## OCR
- Same pattern as `D:\Claude\ENTRYWEB`: Tesseract.js in the browser, all files served from `/vendor/...`
  (no CDN, **no paid/AI OCR API** — user's decision). Language data `eng`, `guj`, `hin` from `@tesseract.js-data/*`.
- Parsers guess; the user always reviews (tap-a-line-to-fill chips). Use `words()` / `\p{L}\p{M}` from
  `lib/indic.ts` instead of `\b` and `[a-z]` so Gujarati/Hindi aren't broken.

## Versioning
- Version lives in `web/package.json` (and `api/package.json`, kept equal). Bump it for each release; the More screen
  shows `ContactBook v<version> · <git commit> · built <date>` (injected by `vite.config.ts` define). Commit before
  publishing so the shown commit matches the code.

## Conventions
- UI: Tailwind utilities + custom `@utility` classes in `index.css` (`card`, `input`, `label`, `btn-primary`,
  `btn-soft`, `btn-ghost`, `btn-danger`, `chip-on/off`). Mobile-first, `max-w-2xl` pages, bottom nav, 16px inputs.
- Plain, friendly wording for Sir; no jargon in the UI. Indian phone formatting via `lib/phone.ts`.
- **The `contactbook` database is the live one** (real Sirs' data; the dev API on :4100 uses the same DB). Never delete
  or edit rows you didn't create. For risky tests, point a copy of `api/.env` at a scratch database instead.
  Test accounts: register throwaway mobiles (`90000000xx`) via `/api/auth/register` and remove them with
  `/api/auth/delete-account` (cleans every table + photo folder). Check afterwards:
  `select count(*) from users where mobile like '90000000%'` should be 0.
- Testing the API with curl over plain http: run a temporary copy with `PORT=4101 COOKIE_SECURE=false node --env-file=.env src/server.js`
  (Secure cookies aren't sent over http), and stop it afterwards. Browsers treat `localhost` as secure, so the normal dev server works there.
- Commits: identity `Investoyard Dev <finwaveai@gmail.com>` (repo-local). Don't commit `api/.env`, `api/data/`,
  `dist*`, logs, `*.tsbuildinfo`.

## Status (as of 2026-12-02, end of day)
Live version **v1.6.0** (commit `27f41db`); GitHub `main`, this folder and the live site are identical.
**The live database currently has 0 accounts** (see the deletion note below), so the first real Sir must register again.
Admin screen is live at /admin with the password the user chose (12 chars).

| Release | What it added |
|---|---|
| Phase 1 | Contacts, events, home dashboard, search/filters, visiting-card scan (Tesseract), offline sync, PWA install |
| Phase 2 | Push reminders, invitation scan → event, gift/shagun log, editable WhatsApp wishes, Excel export, vCard share, PIN/fingerprint app lock |
| Phase 3 | Team logins (assistants share the owner's book, "last edited by"), Reports + follow-ups, Gujarati/Hindi OCR, import from phone picker / .vcf / Excel |
| Registration (counted as v1.3; versions weren't numbered before 1.4.0) | Open registration: Log in / Create account tabs, each account a private book |
| v1.4.0 `8f15aeb` | Delete account (More + login page), version line on More, publish script fixes |
| v1.5.0 `5f5cc84` | Forgot password: one-time recovery key (sign-up / recover / More), admin `reset-password` command, forced new password after a reset |
| v1.6.0 `27f41db` | Admin screen at /admin (stats, all owners + teams, reset / disable / enable / delete), disabled accounts, last-active tracking, noindex; **fix: per-IP lockouts were ineffective behind IIS** (ip:port) |

Deploy history:
- First IIS attempt gave **500.19**: `web.config` used HttpPlatformHandler (not installed) → switched to ASP.NET Core Module V2.
- SSL wildcard was expiring 2026-12-02; renewed by the user (now to 21 May 2027).
- After v1.6.0 the admin screen was briefly off because ADMIN_PASSWORD was set to 9 chars (minimum 12); fixed by the user's
  new 12-char password. The admin screen logs a warning at startup when it's switched off.

## Pending / not yet verified
Verified on the server / in the browser pane only, unless noted. Raise these when relevant:
- **Real-phone checks not yet reported by the user:** installing the PWA, push reminders actually arriving
  (the browser pane blocks notifications, so delivery was never seen end to end), fingerprint/Face ID unlock
  (WebAuthn), camera scan of real printed cards (tests used generated images), Android contact picker.
- **2026-12-02 ~14:27 IST the only real owner account (`bcd69603…`) was deleted through the live app's Delete account**
  (logged in `deploy/logs`, not by Claude's tests). Deletion is permanent and there are no backups.
- **Backups not set up for ContactBook** (highest-priority open item): confirm whether the Investoyard Postgres backup
  covers the `contactbook` DB, and back up `api/data/uploads` (card photos) too.
- **Admin password is weak and was shared in chat** (common name@digits pattern). Suggest the user changes
  `ADMIN_PASSWORD` in api/.env to a private 12+ char password and publishes. Never print or commit it.
- **Open registration has no captcha/OTP**; mobile numbers aren't verified. Per-IP limits (5 sign-ups/hour, login 8 tries,
  recovery 8 tries, admin 5 tries → 15 min) work since v1.6.0 but live in memory, so they reset on every publish/restart.
- **Admin can't log out a user without resetting their password** (sessions are tied to the password hash); disabling
  the account blocks them immediately instead.
- **Excel import**: the server endpoint and column matching were tested; the full on-screen flow wasn't clicked through.
- **Bundle size**: main JS is ~600 KB (Vite warns >500 KB). The admin screen is already lazy-loaded; code-splitting
  Scan/Import/Reports would speed first load further.
- **No automated tests**; verification is manual (type-check + browser + curl scripts).
- **App UI is English only** (the original plan mentioned Gujarati/Hindi labels); only OCR and templates support them.
- **SSL renewal** due before **21 May 2027** (also affects other `*.finwave.co` sites).
