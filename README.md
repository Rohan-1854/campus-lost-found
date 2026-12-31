# Campus Lost & Found

**Live site: https://campus-lf-web.onrender.com** (the first load can take about 30 seconds if the site has been idle)

A solo project, designed and built by **Rohan Raj** ([@Rohan-1854](https://github.com/Rohan-1854)).

A campus-wide lost and found system. Finders report items with photos and hidden identifying
details, security officers log them in and store them, owners find them (with AI photo
matching) and book a visit, and the item is handed over only after the owner answers questions
about details that were never shown publicly. Every step is recorded in a custody chain.

- `server/` — Node.js + Express + MongoDB API
- `web/` — Next.js website (students and staff, security officers, admins)
- `scripts/start.mjs` — one-command launcher for your own computer
- `docs/PRIVACY-FIELDS.md` — which fields are public and which are private
- `docs/guides/OFFICER.md`, `docs/guides/ADMIN.md` — one-page guides with screenshots for security officers and admins

## Run it on your computer (Windows, macOS or Linux)

You need **Node.js 20 or newer** (download the LTS version from https://nodejs.org). Nothing else:
the launcher starts its own local database.

On Windows you can simply **double-click `start-windows.bat`** in the project folder. Or:

1. Open the project folder in a terminal (in VS Code: Terminal > New Terminal).
2. Run:

   ```bash
   npm start
   ```

3. Wait for **"Campus Lost & Found is running"**. Your browser opens **http://localhost:3000** by itself.
   If another program already uses port 3000, the launcher picks 3001 (or the next free port) and
   prints the address to open.

The first run takes about 5 minutes: it installs packages, downloads a local MongoDB (about
100 MB), loads demo data and builds the website. Later runs start in under a minute.
Press **Ctrl+C** to stop. Your data is kept in the `.localdb` folder between runs.
If Windows asks whether Node.js or MongoDB may use the network, allow it on private networks.

| Command | What it does |
|---|---|
| `npm start` | Install (first time), start everything |
| `npm run rebuild` | Rebuild the website after changing its code, then start |
| `npm run reset-demo` | Wipe local data and load fresh demo data, then start (on Windows: double-click `reset-demo-windows.bat`) |
| `npm test` | Run the server tests (needs a running MongoDB in `MONGO_URI`) |
| `npm run test:local` | Run every test against a temporary real MongoDB, no setup (on Windows: double-click `test-windows.bat`) |

### Demo accounts

Sign in with any of these. On your own computer the 6-digit code appears on screen; on a real
deployment it is emailed.

| Email | Role | Try this |
|---|---|---|
| student@demo.edu | Student (the finder of the demo items) | Report a found item with **Take photo** |
| owner@demo.edu | Student (an owner) | Report something lost, claim an item, book a visit |
| officer@demo.edu | Security officer, Central Library Security Office | Receive items, verify an owner, hand over, disposal queue |
| admin@demo.edu | Admin | Reports, campus setup, users and roles, audit log |

A good walkthrough: sign in as **owner**, open *Black backpack* on the board and book a visit.
Then sign in as **officer** (another browser or a private window), type the booking code on the
desk page, tick the ID check, mark the answer, send the handover code, take the live photo and
complete the handover. Sign in as **admin** to see it in Reports and the Audit log.

### Using it on your phone

The launcher prints an address like `http://192.168.1.5:3000`. Open it on a phone on the same
Wi-Fi. On plain `http`, **Take photo** opens the phone's camera app (browsers only allow the live
in-page camera on HTTPS or on `localhost`). For the full live camera on a phone, run the website
with `npm run dev:https` inside `web/`, or deploy it (deployed sites use HTTPS).

## Features

- **Report a found item** in about a minute: photos (live camera or upload), type, place on
  campus, time, a photo of the spot, and hidden details with verification questions.
- **Hand-in guidance**: nearest security office, campus map, walking directions, 24-hour deadline.
- **Security desk**: receive by reference code, desk photo, storage shelf, custody record.
- **Public board** with search, filters, infinite scroll and **search by photo**.
- **Lost reports** with automatic matching (category, wording with synonyms, colour, place,
  time window, and image similarity). Owners are emailed when a match appears; re-checked nightly.
- **AI image matching (CLIP)** runs on your own server, free. The model (~150 MB) downloads on
  first use. Check it with `npm run vision:check` in `server/`. Without it, a built-in colour and
  shape matcher is used.
- **Claims and visits**: owners book a time slot; competing claims are handled.
- **Verification**: ID check plus hidden-detail questions at the desk; failed attempts are
  tracked as a fraud signal.
- **Supervised handover**: owner's one-time code, live photo, entry log (name, registration ID,
  phone, department, hostel, room), encrypted and deleted after the retention period.
- **Disposal queue**: unclaimed items leave the board after the set period; dispose with a record
  or keep longer.
- **Admin**: campus places, security offices (hours, visit length, capacity), item types, rules,
  users and roles, reports (return rate, time to return, hotspots, verification failures), audit log.
- **Privacy**: photos stripped of GPS, private fields encrypted and stored separately, public
  board built from an allow-list and tested in every item state.
- **Live sync**: every open screen updates by itself. When a finder reports an item, the security
  desk sees it arrive; when the desk logs it in, the finder's page changes; owners see their visit
  move from booked to verified to collected, all without refreshing (Server-Sent Events).
- **Phone app and push alerts**: the site installs to the home screen (Android, iPhone, computers)
  and sends lock-screen alerts for matches, visits and codes, even when it is closed. Each person turns
  them on from the dashboard or the bell; signing out stops them on that device. No setup needed: the
  push keys are made on first start and stored encrypted. On an iPhone, add to Home Screen first.
- **Error and uptime alerts**: server errors and crashed pages are emailed to the admin; an hourly
  GitHub check reports when the site is down (see docs/LAUNCH.md, step 8).
- **Notifications**: a bell with unread count and pop-ups for matches, hand-ins, visits, codes,
  handovers and missed visits.
- **QR hand-in and pickup**: the finder's page and the owner's visit ticket show a QR code; the desk
  taps **Scan QR** and the item or visit opens. Scanning with any phone camera works too.
- **My belongings with QR stickers**: register a bag, laptop or ID card and print a sticker. A finder
  who scans it gets a pre-filled report and the owner is told at once. The sticker shows no personal
  details. One tap files a lost report from a registered belonging.
- **Tamper-evident records**: custody, disposal and audit records are chained with SHA-256 hashes;
  Admin > Audit shows whether any record was altered or deleted directly in the database.
- **Hindi interface**: an English / हिंदी switch at the top of every page. Student screens are fully
  translated (dictionary in `web/src/lib/i18n/hi.ts`; anything missing stays in English). Officer and
  admin screens are partly translated. Have a native speaker at the college review the wording.
- **Hindi and Hinglish words** in descriptions (batua, chabi, chashma, kala, neela...) match their
  English equivalents.

## Configuration (`server/.env`)

The launcher creates this file with new secret keys. Settings you may want to change:

| Setting | Meaning |
|---|---|
| `MONGO_URI` | Leave commented out for the built-in database, or paste a MongoDB Atlas URI |
| `ALLOWED_EMAIL_DOMAINS` | e.g. `lpu.in` so only college emails can sign in |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Email for sign-in codes (Brevo's free plan works) |
| `EXPOSE_DEV_OTP` | `true` shows codes on screen; set `false` once email works |
| `VISION_CLIP` | `off` to skip the AI image model |
| `ALERT_EMAIL`, `ALERT_WEBHOOK_URL` | Who is told about server errors (defaults to `ADMIN_EMAIL`); optional Discord/Slack webhook |
| `CAMPUS_TZ` | Time zone of office hours, default `Asia/Kolkata` |
| `PHOTO_STORAGE` | `disk` (default, the uploads folder) or `db` (inside MongoDB, for cloud hosts) |
| `ADMIN_EMAIL` | With `npm run start:cloud` in `server/`: this email becomes an admin |

Never commit `server/.env`. It contains the keys that encrypt private details.

## Put it online

See **[docs/LAUNCH.md](docs/LAUNCH.md)**, step by step: keys (`make-keys-windows.bat`), GitHub,
Brevo for email codes, a MongoDB Atlas database, Render (using the included `render.yaml`) and
encrypted nightly backups with GitHub Actions (`npm run backup` / `npm run restore`).
Security measures and the pre-launch checklist: [docs/SECURITY.md](docs/SECURITY.md).

## Running the parts separately (developers)

```bash
cd server && npm install && npm run seed && npm run seed:demo && npm run dev   # API on :4000
cd web && npm install && npm run dev                                         # website on :3000
```

## API overview

| Area | Endpoints |
|---|---|
| Sign-in | `POST /api/auth/request-otp`, `POST /api/auth/verify-otp`, `GET/PATCH /api/auth/me` |
| Found items | `POST /api/items`, `GET /api/items/mine`, `GET /api/items/:id`, `GET /api/items/:id/matches` (staff) |
| Public board | `GET /api/board`, `GET /api/board/:id`, `POST /api/board/photo-search` |
| Lost reports | `POST /api/lost`, `GET /api/lost/mine`, `GET /api/lost/:id`, `POST /api/lost/:id/close` |
| Claims | `GET /api/claims/slots`, `POST /api/claims`, `GET /api/claims/mine`, `POST /api/claims/:id/cancel` |
| Security desk | `/api/desk/summary`, `/api/desk/items/:id/receive`, `/api/desk/claims/:id/verify`, `/api/desk/claims/:id/handover`, `/api/desk/disposal` |
| Admin | `/api/admin/campus`, `/api/admin/reports`, `/api/admin/queues`, `/api/admin/users`, `/api/admin/audit`, `/api/admin/integrity` |
| Live and notifications | `GET /api/events` (Server-Sent Events), `GET /api/notifications`, `POST /api/notifications/read-all` |
| Belongings (QR stickers) | `GET/POST /api/tags`, `POST /api/tags/:id/lost`, `GET /api/tags/code/:code` (public) |

## Author and licence

Built by Rohan Raj as a solo project. Copyright (c) 2026-2027 Rohan Raj, all rights reserved. The code
is public for viewing only; see [LICENSE](LICENSE) before reusing any of it.
