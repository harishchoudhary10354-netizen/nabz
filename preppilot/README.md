# PrepPilot AI

Mock interview practice with scored feedback. Candidates upload a resume, run video or voice interviews for a target role, and get a report on every answer. Admins manage users, roles and the question bank.

This folder is a complete app: a Node.js + Express backend, a SQLite database, and the PrepPilot frontend (plain HTML, CSS and JavaScript) wired to the API.

## What works

- **Accounts**: register, sign in ("keep me signed in"), sign out, password reset, profile and preferences, password change, account deletion.
- **Resume**: upload PDF, DOCX or TXT (5 MB max). The server reads the text, finds skills, detects sections (summary, experience, projects, education), runs a resume checklist and compares your skills with your target role.
- **Interviews**: choose role, mode (video or voice), experience, difficulty and 5, 8 or 10 questions. Questions come from the database: an introduction, behavioural questions, and technical questions for the role at the right level. Recently asked questions are avoided.
  - Speak your answer (live speech-to-text in Chrome and Edge) or type it. Each answer is saved to the server as you go, drafts survive a page reload, and there is a countdown with auto-finish.
  - Video mode shows your camera so it feels like a real call. **Video is never recorded or uploaded.**
- **Scoring and reports**: each answer gets a 0–100 score plus technical, communication, confidence and clarity scores, strengths, things to improve and a coaching tip. The report adds speaking pace, filler words, and a printable PDF export.
- **Dashboard, career and recommendations**: real averages, practice time, readiness per role (70% recent scores, 30% resume skill match), score-over-time chart, skills to learn, and recommendations you can mark as done.
- **Admin panel**: platform stats, user search, suspend/reactivate, grant admin, live interview monitoring, add/edit roles, add/disable questions.

### How answers are scored

- **With `ANTHROPIC_API_KEY` set**, Claude reviews the whole interview and writes the scores and feedback (model `claude-opus-5-5`, change with `CLAUDE_MODEL`).
- **Without a key**, or if the Claude call fails or declines, a built-in rule-based scorer runs instead: keyword coverage per question, answer length, STAR structure for behavioural questions, examples, filler words, hedging phrases and speaking pace. It is transparent and free, but it checks the shape of an answer, not whether it is correct.

Each report says which scorer was used.

## Run locally

Needs **Node.js 22.13 or newer** (it uses Node's built-in SQLite, so nothing has to be compiled).

```bash
cd preppilot
npm install
npm run seed     # optional: demo accounts, see below
npm start        # http://localhost:3000
npm test
```

Demo accounts from `npm run seed`:

| Email | Password | Role |
|---|---|---|
| demo@preppilot.example | demo12345 | Candidate with 4 past interviews |
| admin@preppilot.example | admin12345 | Admin |

To make your own account an admin: register, then run `npm run make-admin -- you@example.com`.

### Settings

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `DB_FILE` | `data/preppilot.db` | SQLite database file |
| `ANTHROPIC_API_KEY` | not set | Use Claude to score answers |
| `CLAUDE_MODEL` | `claude-opus-5-5` | Model used for scoring |
| `NODE_ENV=production` | | Secure cookies, trusts one proxy hop, hides reset links |
| `SHOW_RESET_LINKS=1` | | Show password-reset links on screen in production (no email service yet) |
| `SEED_DEMO=1` | | Recreate the demo accounts on every start |

**Password reset emails:** no email service is connected yet. The reset link is written to the server log, and outside production it is also shown on screen. Connect an email provider (for example in the `/api/auth/forgot` handler in `src/app.js`) before real users rely on it.

## Deploy

One Node process and one SQLite file. It needs a **persistent disk** so data survives restarts, and HTTPS (camera and microphone only work on HTTPS or localhost).

- **Docker**: `docker build -t preppilot .` then `docker run -p 3000:3000 -v preppilot-data:/data preppilot`.
- **Render / Railway / Fly.io**: set the root directory to `preppilot`, build with `npm ci --omit=dev`, start with `npm start`, mount a disk and point `DB_FILE` at it, and set `NODE_ENV=production`.
- Back up the database file regularly.

## Project layout

```
preppilot/
  src/
    server.js      starts the app
    app.js         routes: auth, profile, resume, interviews, insights, admin
    db.js          SQLite schema and migrations
    catalog.js     starting job roles, question bank and skill dictionary
    resume.js      PDF/DOCX/TXT text extraction and resume analysis
    evaluator.js   answer scoring (Claude, with the rule-based fallback)
    insights.js    dashboard, career and recommendation calculations
  public/          the frontend (one HTML page + one script per screen)
    js/app.js      shared API client, app shell, icons and charts
    css/style.css  design system
  scripts/         seed-demo.js, make-admin.js
  test/            API tests (node --test)
```

## Security

- Passwords hashed with scrypt. Sessions are random IDs in HttpOnly, SameSite=Lax cookies (Secure in production).
- Every state-changing API call must send an `X-PrepPilot: 1` header (blocks cross-site form posts).
- Every query is scoped to the signed-in user; tests check users can't read each other's interviews.
- Strict Content-Security-Policy; all user text is escaped before display.
- Rate limits on sign-in, sign-up and password reset. Suspending a user signs them out everywhere.
