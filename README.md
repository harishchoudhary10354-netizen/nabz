# Nabz OPD Desk

OPD software for general physicians in India: a token queue patients can follow from their phone, fast prescriptions (print or WhatsApp), follow-up reminders for chronic patients, and daily collections.

**Live demo:** https://nabz-demo-ks5p.onrender.com · log in with `demo@nabz.example` / `demo12345` (demo data resets on every restart; the free server can take about a minute to wake up). Patient booking page: [/c/demo-clinic](https://nabz-demo-ks5p.onrender.com/c/demo-clinic)

![Nabz landing page](docs/screenshots/landing.jpg)

**Stack:** Node.js 22 (built-in SQLite), vanilla JS front end, server-rendered patient pages, Docker, Render. 10 API tests with `node --test`.

## What's in it

- **Clinic accounts**: doctor signup and login, receptionist (staff) logins, password change, account deletion.
- **Queue**: walk-in tokens, returning-patient lookup by mobile, move up, call out of order, "not present" moves the patient back two places, and live wait estimates learned from today's actual consult times.
- **Consult**: vitals, diagnosis, favourite-medicine chips, "repeat last visit's medicines", advice, next-visit date, chronic condition, allergies, fee and UPI/cash. Drafts autosave.
- **Prescription**: A5 printable page with the doctor's name, registration number and clinic details, plus a ready-to-send WhatsApp message.
- **Follow-ups**: every next-visit date becomes a follow-up. One-tap WhatsApp reminder. When the patient comes back and the consult is finished, the follow-up closes automatically and counts toward "₹ recovered".
- **Patient pages (no login)**: `/c/<clinic>` to take a token online, and `/t/<code>` showing live position and wait (refreshes every 30 s), with cancel. Printable QR poster in Settings.
- **Reports**: patients, collections by mode, online share, new patients, follow-up returns, typical wait.
- **Data ownership**: CSV export of patients and visits; `npm run backup` for a safe SQLite backup.

WhatsApp uses click-to-chat links (`wa.me`): the message opens in WhatsApp ready to send from the clinic's phone. This needs no Meta approval. Fully automatic sending through the WhatsApp Business API is the next step.

## Run locally

Needs Node.js 22.13 or newer. It uses Node's built-in SQLite, so nothing has to be compiled.

```bash
npm install
npm run seed     # optional: demo clinic, login demo@nabz.example / demo12345
npm start        # http://localhost:3000
npm test
```

Environment variables: `PORT` (default 3000), `DB_FILE` (default `data/nabz.db`), `NODE_ENV=production` (secure cookies, trusts one proxy hop).

## Deploy

The app is one Node process with a SQLite file. It needs **a persistent disk** so data survives restarts.

- **Render**: push this repo to GitHub, choose "New > Blueprint", and select the repo. `render.yaml` creates a Singapore web service with a 1 GB disk (Starter plan, needed for disks).
- **Railway / Fly.io / any VPS**: use the `Dockerfile` and mount a volume at `/data`.
- Put it behind HTTPS (Render and Railway do this automatically). Point a domain at it, e.g. `app.yourdomain.in`.
- Schedule `npm run backup` daily and copy backups off the server.

### Free demo hosting

On Render's Free plan (no disk), set `SEED_DEMO=1` so the demo clinic (demo@nabz.example / demo12345) is recreated on every start. **Data is wiped on every restart, so never use this for real patients.**

## Security notes

- Passwords hashed with scrypt; sessions are random 256-bit IDs in HttpOnly, SameSite=Lax cookies (Secure in production), 30-day sliding expiry.
- CSRF: every state-changing API call must carry an `X-Nabz: 1` header; public forms check `Origin`.
- Every query is scoped to the logged-in clinic; tests check clinics can't read each other's data.
- Strict Content-Security-Policy, all output escaped, CSV export neutralises spreadsheet formulas.
- Rate limits on login, signup and public booking.

## Before going live with real patients

- Health data is sensitive personal data under India's DPDP Act 2023. Publish a privacy policy and terms, collect patient consent at booking, and decide where data is hosted (Render Singapore is outside India; an India-region host such as AWS Mumbai keeps data in-country).
- Prescriptions must follow NMC rules: the doctor's registration number is printed, and generic names are recommended.
- Have a doctor check the default medicine shortcuts. They are only shortcuts, and the doctor confirms every drug and dose.

## Roadmap

1. WhatsApp Business API: automatic token, turn-near and reminder messages, plus a chatbot for booking.
2. Voice-dictated prescriptions in Hindi and English.
3. ABDM integration (ABHA ID, health records sharing) to qualify for the Digital Health Incentive Scheme.
4. UPI payment links and multi-doctor clinics.
