# Launching Campus Lost & Found

This puts the app online at a public **https** address with real email sign-in codes, college
emails only, and an encrypted backup every night. Plan about an hour. Everything below can start
on free plans; the last section says when to upgrade.

You will create four free accounts: **GitHub** (the code), **Brevo** (sends the emails),
**MongoDB Atlas** (the database) and **Render** (runs the app).

> Keep a password manager open (Bitwarden is free). Several steps give you a key or password
> that you must save **before** you paste it anywhere else.

---

## 1. Make your keys (on your laptop, 1 minute)

Double-click **`make-keys-windows.bat`** in the project folder (or run `npm run keys` in `server/`).
It prints three keys. Save all three in your password manager now:

| Key | What it protects | If you lose it |
|---|---|---|
| `ENCRYPTION_KEY` | Hidden item details, handover records | They can **never** be read again. The server also refuses to start with a different key. |
| `JWT_SECRET` | Sign-in sessions | Nothing lost; everyone just signs in again |
| `BACKUP_KEY` | The nightly backups | Old backups can't be opened |

## 2. Put the code on GitHub (5 minutes)

1. Unzip the project (it already contains its history).
2. **GitHub Desktop** > *File* > *Add local repository* > choose the `campus-lost-found` folder.
3. *Publish repository*. Name: `campus-lost-found`. Keep **"Keep this code private" ticked**.

`server/.env` and backup files are never uploaded (they are in `.gitignore`).

## 3. Set up email with Brevo (15 minutes)

1. Sign up at **brevo.com** (free plan: 300 emails a day, enough for a few hundred sign-ins daily).
2. **Add the sender address** the codes will come from: *Settings > Senders, domains & dedicated IPs >
   Senders > Add a sender*. Brevo emails that address a confirmation link; click it.
   - **Best:** an address on a domain you own (for example `lostfound@yourproject.in`), and on the
     *Domains* tab add Brevo's DNS records for that domain. Emails then reliably reach inboxes.
   - **To start:** a Gmail address made for the project (for example `lpu.lostfound@gmail.com`) works,
     but more emails may land in spam. Test with your own LPU email in step 6.
3. **Create an API key:** *Settings > SMTP & API > API keys > Generate a new API key*, name it
   `campus-lost-found`. Copy it into your password manager (it is shown once).

Why the API key and not SMTP: Render's free plan blocks the usual email ports (25, 465, 587). The
app sends through Brevo's web API instead, which works on every host.

## 4. Create the database with MongoDB Atlas (10 minutes)

1. Sign up at **mongodb.com/cloud/atlas** and create a **free M0** cluster. Provider AWS, region
   **Mumbai (ap-south-1)**.
2. *Database Access* > *Add new database user*: username `campuslf`, *Autogenerate secure password*,
   role *Read and write to any database*. Save the password in your password manager.
3. *Network Access* > *Add IP address* > *Allow access from anywhere* (`0.0.0.0/0`). Render's
   addresses change, so this is needed; the strong password protects the database.
4. *Clusters* > *Connect* > *Drivers*: copy the connection string. Put your password in place of
   `<db_password>` and add the database name `campus_lost_found` before the `?`:

   `mongodb+srv://campuslf:YOURPASSWORD@cluster0.xxxxx.mongodb.net/campus_lost_found?retryWrites=true&w=majority`

   Save this full string in your password manager too.

## 5. Put the app online with Render (15 minutes, plus about 5 minutes building)

1. Sign up at **render.com** with your GitHub account and allow it to see the `campus-lost-found` repository.
2. *New* > **Blueprint** > pick `campus-lost-found`. Render reads `render.yaml` and creates two
   services: `campus-lf-api` and `campus-lf-web`.
3. Fill in what it asks for:

| Setting | Service | What to enter |
|---|---|---|
| `MONGO_URI` | api | The full connection string from step 4 |
| `ENCRYPTION_KEY` | api | From step 1 |
| `JWT_SECRET` | api | From step 1 |
| `ADMIN_EMAIL` | api | Your own email (for example your `@lpu.in` address). You become the first admin |
| `BREVO_API_KEY` | api | From step 3 |
| `MAIL_FROM` | api | `Campus Lost & Found <the sender you verified in step 3>` |
| `ALLOWED_EMAILS` | api | Leave empty (you can add security staff from the app) |
| `WEB_ORIGIN` | api | `https://campus-lf-web.onrender.com` |
| `API_URL` | web | `https://campus-lf-api.onrender.com` |

   Already set for you: `ALLOWED_EMAIL_DOMAINS=lpu.in` (only college emails can sign up; if staff
   use another domain such as `lpu.co.in`, add it with a comma), `EXPOSE_DEV_OTP=false` (codes are
   emailed, never shown on screen), photos stored in the database, India time zone.

4. Click **Apply**. The first build takes about 5 minutes. On first start it loads the 73 LPU
   places, the two security offices and the item types.
5. If Render gave your services different addresses than above, change `WEB_ORIGIN` and `API_URL`
   to the real ones and use *Manual Deploy* on the website.

The server refuses to start, with a clear message in Render's *Logs*, if email isn't set up, if
`MAIL_FROM` is missing, if a key is too short, or if `ENCRYPTION_KEY` doesn't match the database.

## 6. Check it works (10 minutes)

1. Open `https://campus-lf-web.onrender.com` and sign in with your `ADMIN_EMAIL`. The code arrives
   by email (check spam the first time and mark it *Not spam*).
2. *Admin* > *Users* > **Send me a test email**. The *Email* box should say codes are sent from your
   sender, with no warnings.
3. Try signing in with a Gmail address: it must be refused ("Use your college email").
4. *Admin* > *Users* > **Add a person** for each security officer, choosing their office
   (Main Gate or Central Library). They can sign in even with a non-college email.
5. *Admin* > *Campus setup* > *Security offices*: set the real opening hours and phone numbers.

## 7. Turn on nightly backups (5 minutes)

**Private repositories only.** In a public repository anyone signed in to GitHub can download the
backup files, so the job skips itself there. Run `npm run backup` in the `server` folder on your own
computer instead (with `MONGO_URI` and `BACKUP_KEY` set in `server/.env`).

The free M0 database has no automatic backups, so the project backs itself up with GitHub:

1. On github.com open your repository > *Settings* > *Secrets and variables* > *Actions* >
   *New repository secret*. Add two secrets:
   - `MONGO_URI`: the connection string from step 4
   - `BACKUP_KEY`: from step 1
2. *Actions* tab > *Daily database backup* > **Run workflow** to make the first one now. It should
   finish green in about a minute.

From then on it runs every night at 2:00 AM India time and keeps 30 days of backups (each run's
*Artifacts* section has the file). The files are encrypted with `BACKUP_KEY`, so they are useless
to anyone without it.

**Restoring** (only if something went wrong), on your laptop in the `server` folder, with
`MONGO_URI` and `BACKUP_KEY` set in `server/.env`:

```
npm run restore -- path\to\campus-lf-backup-....lfbak          (checks the file, changes nothing)
npm run restore -- path\to\campus-lf-backup-....lfbak --yes    (replaces the database)
```

Then restart the API on Render. `ENCRYPTION_KEY` must still be the original one.

## 8. Turn on error and uptime alerts (5 minutes)

**Error emails** are already on: when the server hits an error, or a page crashes in a visitor's
browser, `ADMIN_EMAIL` gets an email through Brevo with what happened and where. The same error is
sent at most once every 30 minutes (and at most 30 a day), so a broken page can't flood the inbox.

- To send them to someone else, set `ALERT_EMAIL` on `campus-lf-api`.
- For a message on your phone too, create an incoming webhook in Discord (*Server settings >
  Integrations > Webhooks*), Slack or Google Chat and paste its address into `ALERT_WEBHOOK_URL`.
- Render's *Logs* line `[alerts] errors are reported to ...` confirms it is on.

**Uptime check** (tells you when the site is down, not just when it errors):

1. GitHub repository > *Settings* > *Secrets and variables* > *Actions* > **Variables** tab >
   *New repository variable*: `SITE_URL` = `https://campus-lf-web.onrender.com` (your real address).
2. *Actions* tab > *Uptime check* > **Run workflow**. It should finish green.

It then checks `/api/health` every hour (this also tests the database). If the site doesn't
answer for 3 minutes the run fails and GitHub emails you. Make sure *Settings > Notifications >
Actions* on your GitHub account has email turned on.

## 9. When to upgrade (prices change; check the providers' pages)

| Upgrade | Why | When |
|---|---|---|
| Render **Starter** for `campus-lf-api` | Free services sleep after 15 minutes idle; the first person after that waits about a minute. Two free services also share 750 hours a month | Before announcing to students |
| Atlas **Flex** | Automatic daily snapshots (the last 8 kept) on top of the GitHub backups, and more space than M0's 512 MB | Once photos start filling the database |
| Brevo paid plan or own domain | More than 300 emails a day, better inbox delivery | If codes go to spam or you hit the daily limit |
| `VISION_CLIP=on` (needs a bigger API instance) | AI photo matching | When there's budget for 2 GB memory |

## Troubleshooting

| Problem | Fix |
|---|---|
| Render log: *Email is not set up* | Add `BREVO_API_KEY` and `MAIL_FROM` to `campus-lf-api` |
| *Brevo refused the email (400 ... sender)* | `MAIL_FROM` must be exactly the sender you verified in Brevo |
| *Brevo did not accept the API key (401)* | Copy the API key again (not the SMTP key) |
| Codes arrive in spam | Authenticate a domain in Brevo (step 3), or ask students to mark it *Not spam* |
| Render log: *ENCRYPTION_KEY does not match* | Paste back the original key from your password manager |
| Sign-in works but pages show errors | `API_URL` (web) and `WEB_ORIGIN` (api) must be the exact `https://` addresses; redeploy the website after changing `API_URL` |
| Atlas: *bad auth* | The password in `MONGO_URI` is wrong, or has special characters that need URL-encoding (generate one without them) |
