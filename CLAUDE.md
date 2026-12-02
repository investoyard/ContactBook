# ContactBook — notes for Claude

Mobile-first, offline-first PWA for business owners ("Sir" — several of them) to manage business relations, events (birthdays, weddings,
besnu…), gifts/shagun and reminders. Light theme, purple brand (`brand-600 #7c3aed`). Users are in India
(Gujarat): dates shown `dd-MM-yyyy`, timezone Asia/Kolkata, ₹ amounts, Gujarati/Hindi text appears in data.

Live: **https://contacts.finwave.co** · Repo: https://github.com/investoyard/ContactBook (branch `main`)

## Layout
```
api/      Node 24 + Express 5 (ESM, plain JS) + Prisma 6 → PostgreSQL. Also serves web/dist and /vendor (OCR files).
  src/server.js       app wiring, security headers, /vendor static, SPA fallback
  src/auth.js         login/register/me/password/delete-account (open registration, 5 sign-ups per IP per hour); requireUser sets req.user, req.bookId, req.isOwner; requireOwner
  src/sync.js         GET/POST /api/sync — offline sync of contacts, events, gifts, attachment links
  src/attachments.js  photo uploads (magic-byte check, 10 MB) → api/data/uploads/<bookId>/<id>.<ext>
  src/push.js         web-push subscribe/test + reminder job (every minute, per book, reminder_log de-dupe)
  src/settings.js     per-book settings (WhatsApp templates, reminder time/days); PUT is owner-only
  src/team.js         owner adds/resets/removes assistants
  src/export.js       Excel exports (SheetJS)   src/import.js  Excel/CSV → rows for the import screen
  prisma/schema.prisma + migrations/
web/      React 19 + Vite 8 + TypeScript + Tailwind 4 + vite-plugin-pwa; Dexie (IndexedDB) local DB.
  src/lib/db.ts       local tables + types       src/lib/sync.ts   push/pull engine (outbox, last-write-wins)
  src/lib/repo.ts     ALL writes go here (save local → queue in outbox → requestSync)
  src/lib/ocr.ts      Tesseract.js worker (eng / eng+guj / eng+hin), PDF.js; files from /vendor
  src/lib/cardParser.ts, inviteParser.ts   rule-based OCR text → fields (English + Gujarati + Hindi)
  src/lib/importer.ts vCard / phone picker / Excel rows → contacts      src/lib/wish.ts  WhatsApp templates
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
- **IIS / DNS / SSL changes are done by the user.** Give them steps; don't change IIS config yourself.
- SSL: wildcard `*.finwave.co` (Sectigo), renewed to **21 May 2027**.

## Database
- Shared portable PostgreSQL 16 on `127.0.0.1:5433` (it belongs to the Investoyard project, service
  `investoyard-postgres`). ContactBook has its own DB `contactbook` + role `contactbook_app`, plus
  `contactbook_shadow` for `migrate dev`. Superuser psql: `D:\Investoyard\.tools\pgsql\bin\psql.exe -h 127.0.0.1 -p 5433 -U postgres -w`.
- **Stop the API before `prisma generate`/`migrate dev`** — on Windows the running Node locks the Prisma engine (EPERM).
- Secrets live only in `api/.env` (DATABASE_URL, JWT_SECRET, VAPID keys, COOKIE_SECURE=true in production). Never commit it.

## Data model rules (easy to break)
- **Anyone can register** (user's decision, 2026-12-02). Each registered account is an owner with its own private
  book; owners never see each other's data.
- **Delete account** (More screen and login page): mobile + password + typing DELETE. Owner → `deleteBook()` erases
  every row of the book, the photo folder `api/data/uploads/<ownerId>`, settings, push subscriptions and team logins.
  Assistant → only their login. Any new table holding book data must be added to `deleteBook()` in auth.js.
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
- **The `contactbook` database is live with Sir's real data** (the dev API on :4100 uses the same DB). Never delete
  or edit rows you didn't create. For risky tests, point a copy of `api/.env` at a scratch database instead.
  Test accounts: register throwaway mobiles (e.g. 9000000011) via `/api/auth/register`, then delete exactly those users and their rows.
- Commits: identity `Investoyard Dev <finwaveai@gmail.com>` (repo-local). Don't commit `api/.env`, `api/data/`,
  `dist*`, logs.
