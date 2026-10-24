# Putting Campus Lost & Found online

This gives the app a public **https** address that works on any phone. HTTPS also lets the
in-app camera and QR scanner work on phones. Everything below has a free plan.

You need three free accounts: **GitHub** (the code), **MongoDB Atlas** (the database) and
**Render** (runs the app). Optional: **Brevo** to email sign-in codes.

## 1. Put the code on GitHub

1. Unzip the project. It already contains its git history.
2. Open **GitHub Desktop** > *File* > *Add local repository* > choose the `campus-lost-found` folder.
3. Click **Publish repository**. Keep **Keep this code private** ticked if you don't want it public.

`server/.env` is never uploaded (it is in `.gitignore`).

## 2. Create the database (MongoDB Atlas)

1. Sign up at https://www.mongodb.com/cloud/atlas and create a free **M0** cluster (region: Mumbai).
2. *Database Access*: add a user with a password.
3. *Network Access*: add `0.0.0.0/0` (Render's addresses change).
4. *Connect* > *Drivers*: copy the connection string. Replace `<password>` and put the database
   name before the `?`, for example:
   `mongodb+srv://rohan:YOURPASS@cluster0.abcd.mongodb.net/campus_lost_found?retryWrites=true&w=majority`

## 3. Deploy on Render

1. Sign up at https://render.com with your GitHub account.
2. *New* > **Blueprint** > pick your repository. Render reads `render.yaml` and creates two services:
   `campus-lf-api` and `campus-lf-web`.
3. Fill in what it asks for:

| Setting | Service | What to enter |
|---|---|---|
| `MONGO_URI` | api | The Atlas connection string from step 2 |
| `ADMIN_EMAIL` | api | Your email. You become the first admin |
| `ALLOWED_EMAIL_DOMAINS` | api | `lpu.in` (or leave empty while testing) |
| `WEB_ORIGIN` | api | `https://campus-lf-web.onrender.com` (your website's address) |
| `API_URL` | web | `https://campus-lf-api.onrender.com` (your API's address) |
| `SMTP_*`, `MAIL_FROM` | api | From Brevo, see step 4. Leave empty for now if you set `EXPOSE_DEV_OTP` |

4. Click **Apply**. The first deploy takes about 5 minutes. The first start loads the campus places,
   security offices and item types.
5. Open the website's address and sign in with your `ADMIN_EMAIL`.

If the addresses Render gives you differ from the ones above, update `WEB_ORIGIN` and `API_URL`
and redeploy the website (it needs `API_URL` when it builds).

## 4. Email sign-in codes (Brevo, free 300 emails a day)

1. Sign up at https://www.brevo.com, verify a sender email.
2. *SMTP & API* > *SMTP*: copy the server, port, login and generate an SMTP key.
3. In Render, api service > *Environment*: set `SMTP_HOST=smtp-relay.brevo.com`, `SMTP_PORT=587`,
   `SMTP_USER`, `SMTP_PASS`, and `MAIL_FROM="Campus Lost & Found <your-verified-sender>"`.

**Showing a demo without email:** set `EXPOSE_DEV_OTP=true` and `SEED_DEMO=true` on the api service
before the first deploy. Codes then appear on screen and the demo accounts work. Turn both off for
real use, because anyone could sign in as anyone.

## 5. After it's live

- *Admin* > *Campus setup* > **Import places**: paste your real blocks, hostels and offices from a
  spreadsheet (name, code, type, lat, lng). The nearest security office is filled in automatically.
- *Admin* > *Users*: make security officers and assign their desks.
- Free Render services sleep after 15 minutes without visitors; the first visit after that takes
  about a minute. A paid plan (or any always-on server) avoids this and has room for the AI image model
  (`VISION_CLIP=on`).

## Running on your own server instead

Any machine with Node.js 20+ and MongoDB works: set the same variables in `server/.env`, then
`npm start` in the project folder (see the README), behind HTTPS (for example with Caddy or nginx).
