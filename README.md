# Campus Lost & Found

A campus-wide lost and found system with hidden-detail ownership verification, security-supervised
handover and a full custody chain.

- `server/` — Node.js + Express + MongoDB API
- `web/` — Next.js app (students, security officers, admins)

## Run locally

Requirements: Node.js 20+, MongoDB 6+ running locally (or a MongoDB Atlas connection string).

```bash
# API
cd server
cp .env.example .env      # set JWT_SECRET and ENCRYPTION_KEY
npm install
npm run seed              # campus blocks, security offices, categories, demo accounts
npm run dev               # http://localhost:4000

# Web (new terminal)
cd web
npm install
npm run dev               # http://localhost:3000
```

Demo accounts (sign in with the code shown on screen in development):

| Role | Email |
|---|---|
| Student | student@demo.edu |
| Security officer | officer@demo.edu |
| Admin | admin@demo.edu |

## Build status

- [x] Phase 1: foundation, data model, OTP sign-in, roles
- [x] Phase 2: report a found item
- [x] Phase 3: security desk and custody chain
- [ ] Phase 4: public board, lost reports, matching
- [ ] Phase 5–6: claims, appointments, verification, handover
- [ ] Phase 7–8: admin, reports, disposal, tests, deployment
