# ContactBook

Mobile-first PWA for business relations, events and reminders. Light theme, installable, works offline.

## Stack
- **web/** – React + Vite + TypeScript + Tailwind, `vite-plugin-pwa`. Local offline DB in IndexedDB (Dexie).
- **api/** – Node + Express 5 + Prisma, PostgreSQL. Serves the built app, `/api`, and the OCR files under `/vendor`.
- **Database** – own `contactbook` database + `contactbook_app` role on the shared portable Postgres (`127.0.0.1:5433`).
- **OCR** – same setup as ENTRYWEB: Tesseract.js (English) + PDF.js running in the browser, served from this server. No paid API.

## Phase 1 features
- Log in / **Create account** on the login page: anyone can register, and each account is a separate owner with its
  own private contacts and events (sign-ups limited to 5 per network per hour). Mobile + password, 30-day session, brute-force lock.
- Contacts: several numbers, email, company, designation, relation, A/B/C priority, "introduced by" link, tags, city, address, notes,
  last-contacted date, duplicate-number warning, one-tap Call / WhatsApp / SMS / Email / Maps.
- Events: birthday, anniversary, wedding, condolence, opening, festival, meeting; "event of" (self, son…), place, yearly repeat,
  status (attended / wished / missed). Shows "51st birthday" style counts.
- Home dashboard: today, tomorrow, this week, later this month; WhatsApp wish with a ready message.
- Scan card: camera or gallery / PDF → shrink on phone → OCR → rule-based parser fills the form → user checks and edits →
  saved with the card photo (front and back). Tap any scanned line to move it into the right field.
- Offline: every change is saved on the phone first and synced when online (last edit wins). Card photos queue and upload later.

## Run locally
```powershell
npm --prefix api run dev     # API on http://127.0.0.1:4100
npm --prefix web run dev     # app on http://localhost:5180 (proxies /api and /vendor)
```
Or build once and use only the API: `npm --prefix web run build`, then open http://localhost:4100.

## Admin screen
Open **https://contacts.finwave.co/admin** and log in with `ADMIN_PASSWORD` from `api/.env` (change it there any time;
it takes effect after the next publish). It shows totals (owners, assistants, contacts, events, photos, storage, active users)
and every owner with their team, data counts, last activity and recovery-key status. Actions per account:
**Reset password** (temporary password, user must choose a new one), **Disable / Enable** (a disabled owner blocks their
assistants too; no data deleted) and **Delete** (type the mobile number to confirm). Every admin action is written to
`deploy/logs`. 5 wrong admin passwords lock the screen for 15 minutes.

## Forgotten passwords
- **Owner:** login page → *Forgot password?* → mobile + recovery key + new password. The key is shown once at sign-up
  (or More → Password recovery). After using it the owner gets a new key.
- **Owner who lost the key too (admin):** after confirming who they are, use **Reset password** on the admin screen, or run
  ```powershell
  npm --prefix api run reset-password -- 9876543210
  ```
  It prints a temporary password, logs out their devices, and the app asks them to choose a new password after login.
- **Assistant:** their owner resets it in More → Team.

## Database
```powershell
cd api; npx prisma migrate dev --name <change>   # new migration (uses contactbook_shadow)
cd api; npx prisma migrate deploy                # apply on the server
```

## Deploy on this server (IIS)
Live at **https://contacts.finwave.co**. The IIS site's physical path is `D:\Claude\ContactBook\deploy`
(`deploy/web.config`, ASP.NET Core Module V2 — this server has no HttpPlatformHandler), so it runs from this folder.

**Publishing an update:**
```powershell
.\deploy\publish.ps1            # publish the code in this folder
.\deploy\publish.ps1 -Pull      # git pull first, then publish
.\deploy\publish.ps1 -BuildOnly # only check it builds (no downtime)
```
It builds the app while the site stays online, then shows an "Updating…" page for a few seconds while it installs
packages, applies database migrations and switches to the new build, and finally checks `/api/health`.
If something fails, the previous build is restored and the site comes back. Phones get the new version the next
time the app is opened.

First-time setup on a new server: copy `api/.env` (not in Git; see `api/.env.example`, set `COOKIE_SECURE=true`),
point an IIS site at `deploy/`, bind HTTPS, grant the app pool read on the repo and modify on `api/data` and `deploy/logs`.

## Phase 2 features
- **Push reminders** – `web-push` (VAPID keys in `api/.env`). A job runs every minute and, at the user's chosen time
  (default 08:00, timezone Asia/Kolkata), sends one notification per group: today / tomorrow / in N days (default 0, 1, 7).
  `reminder_log` stops duplicates after a restart. Needs HTTPS; on iPhone the app must be installed to the home screen.
- **Invitation scan** (`/scan/invite`) – wedding, reception, engagement, opening, griha pravesh, besnu / prayer meet, sneh milan…
  Fills type, date, event-of, venue, programme and "invited by"; up to 4 pages; photo saved with the event.
- **Gifts & shagun** – given / received, cash / gift, amount, per event and per contact, with totals.
- **WhatsApp wishes** – editable message per event type (any language) with `{name} {fullname} {eventof} {event} {years} {company}`;
  the Wish sheet lets you edit before sending and marks the event as wished.
- **Export** – Excel of contacts (filter by tag / relation) and of events + gifts. Share a contact as a vCard.
- **App lock** – 4-digit PIN (PBKDF2, stored only on the phone), auto-lock timing, optional fingerprint / Face ID (WebAuthn).

## Phase 3 features
- **Team** (`/settings/team`) – the owner adds assistants (own mobile + password). Everyone works in the owner's book
  (`req.bookId` = owner id); rows record `updated_by`, shown as "Last edited by …". Only the owner manages the team,
  message templates and reminder settings. Changing / resetting a password logs that person out of other devices
  (the session token is tied to the password). Reminders go to every team member's subscribed devices.
- **Reports** (`/reports`) – follow-up list (not contacted in 30/60/90/180 days), events per month for 12 months,
  missing details (key contacts without birthday, no mobile, no relation), gifts this year, breakdown by relation / city / tag.
  Home shows a follow-up card for key contacts not contacted in 90+ days. All computed on the phone, works offline.
- **Gujarati / Hindi OCR** – per-phone "Language on the card" choice (English, + ગુજરાતી, + हिन्दी); language data
  served from `/vendor/tessdata`. Card and invitation parsers understand Gujarati / Hindi words, digits and month names.
- **Import** (`/contacts/import`) – Android contact picker, `.vcf` files (incl. quoted-printable names and birthdays),
  Excel / CSV with column matching (birthday / anniversary columns become yearly events). Same mobile number = skipped.
  A birthday without a year is stored as 1904 and shown without the year or an "Nth" count.
