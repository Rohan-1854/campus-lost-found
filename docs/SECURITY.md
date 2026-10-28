# Security

How Campus Lost & Found protects accounts, items and personal details, and what to check before
going live. Every point below has an automated test in `server/tests/` (most in `security.test.js`).

## Accounts and sign-in

- **No passwords.** People sign in with a 6-digit code sent to their college email. Only a bcrypt hash of
  the code is stored, it expires in 10 minutes and works once.
- **Guessing is capped.** 5 tries per code, counted before the check in one atomic step (so tries sent at
  the same moment can't slip past the limit), 15 tries per email per hour, and 5 codes per email per hour.
  At most about 1 chance in 66,000 per hour of guessing someone's code.
- **Sessions** are an `HttpOnly`, `SameSite=Lax` cookie (also `Secure` on HTTPS), signed with HS256 only,
  valid 7 days. *Sign out on all devices* (Privacy page) ends every session at once; disabling an account
  (Admin > Users) signs the person out everywhere immediately.
- **College emails only:** set `ALLOWED_EMAIL_DOMAINS=lpu.in` so outsiders can't sign up.

## Who can see what

- The public board is built from an allow-list of fields. Hidden details, the finder's identity, the
  location photo and the handover log are stored separately (hidden details AES-256-GCM encrypted).
- **ID cards and wallets** show no photo on the board (Admin > Campus setup > item types: *Hide photos*),
  because the photo would reveal the details used to check the owner.
- **Officers only see their own office's items** in detail. The exception is an item still on its way,
  which any desk can open to receive it.
- **Nobody decides their own case:** an officer can't log in an item they reported, or verify or hand over
  an item they claimed.
- Lost-report photos are visible only to their owner and security staff. Photos have all metadata
  (GPS, camera details) removed and are re-encoded; images that would expand past 50 megapixels are refused.
- Every look at hidden details or a handover record is written to the audit log, which (with custody and
  disposal records) is hash-chained: Admin > Audit > *Check records* shows any edit made directly in the database.

## Attacks the app blocks

| Attack | Protection |
|---|---|
| Cross-site request forgery | `SameSite` cookie, and the API refuses changes from other websites (`Sec-Fetch-Site` / `Origin` check) |
| Cross-site scripting | React escapes all text; Content-Security-Policy allows scripts, images and connections from this site only |
| Clickjacking | `X-Frame-Options: DENY` and `frame-ancestors 'none'` |
| Redirect to a fake site after sign-in | Only paths on this site are accepted in `?next=` |
| NoSQL injection | Every input is validated with zod; query strings can't carry objects (Express 5) |
| Path traversal in photo links | Paths are normalised and must stay inside the photo folder |
| Floods and spam | Rate limits per network, per person and per email; at most 12 live connections per account |
| Oversized uploads | 10 MB per photo, 6 files, limited form fields; slow requests time out |

## Before launch (checklist)

1. `NODE_ENV=production`, strong random `JWT_SECRET` (32+ characters) and `ENCRYPTION_KEY` (the server
   refuses to start without them, and refuses a different `ENCRYPTION_KEY` from the one the database was
   set up with). **Keep `ENCRYPTION_KEY` in a password manager**: without it, hidden details can't be read.
2. `EXPOSE_DEV_OTP=false` and `SEED_DEMO=false`. Set `BREVO_API_KEY` and `MAIL_FROM` so codes go by email
   (the server refuses to start live without email).
3. `ALLOWED_EMAIL_DOMAINS` set to the college's domains.
4. HTTPS only (Render does this; on your own server use Caddy or nginx with a certificate).
5. MongoDB with a strong password, and the nightly encrypted backup (`.github/workflows/backup.yml`)
   turned on and tested once. Atlas Flex and above also keep their own daily snapshots.
6. `TRUST_PROXY`: the number of proxies in front of the API. If it is wrong, per-network limits switch
   themselves off rather than locking the campus out; per-person and per-email limits always apply.
7. Run `npm audit` in `server/` and `web/` before each release.
