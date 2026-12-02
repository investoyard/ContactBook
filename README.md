# ContactBook

Mobile-first PWA for business relations, events and reminders. Light theme, installable, works offline.

## Stack
- **web/** – React + Vite + TypeScript + Tailwind, `vite-plugin-pwa`. Local offline DB in IndexedDB (Dexie).
- **api/** – Node + Express 5 + Prisma, PostgreSQL. Serves the built app, `/api`, and the OCR files under `/vendor`.
- **Database** – own `contactbook` database + `contactbook_app` role on the shared portable Postgres (`127.0.0.1:5433`).
- **OCR** – same setup as ENTRYWEB: Tesseract.js (English) + PDF.js running in the browser, served from this server. No paid API.

## Phase 1 features
- First-run "create account", then mobile + password login (30-day session, brute-force lock).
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

## Database
```powershell
cd api; npx prisma migrate dev --name <change>   # new migration (uses contactbook_shadow)
cd api; npx prisma migrate deploy                # apply on the server
```

## Deploy on this server (IIS)
1. `npm --prefix web run build`
2. In `api/.env` set `COOKIE_SECURE=true`.
3. IIS site → physical path `D:\Claude\ContactBook\deploy` (uses `deploy/web.config`, HttpPlatformHandler, like ENTRYWEB).
4. Bind a domain with HTTPS (e.g. win-acme). Camera, install and offline mode need HTTPS.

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
