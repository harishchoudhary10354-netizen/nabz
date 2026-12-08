# PrepPilot AI

Mock interview practice with scored feedback. Candidates upload a resume, run video or voice interviews for a target role, and get a report on every answer. Admins manage users, roles and the question bank.

This folder is a complete app: a Node.js + Express backend, a SQLite database, and the PrepPilot frontend (plain HTML, CSS and JavaScript) wired to the API.

## What makes it stand out

- **An interviewer that talks back.** Questions are read aloud (browser speech synthesis), your answer is transcribed live, and vague or incomplete answers get a **follow-up question**, on up to about half the questions, like a real panel. Once you answer by voice, the next question is read and the mic opens hands-free.
- **Questions about you.** Switch on "Ask about my resume" and/or paste a job description: up to half the interview is written for you (your own projects, the job's requirements, skills the job wants that your resume lacks).
- **Model answers and key-point checklists.** Every question shows a strong answer side by side with yours (and can read it aloud), plus a checklist of the key points you covered and missed.
- **Retry a question** and see "You improved by 12 points" against your first attempt. Each report suggests your quickest win.
- **Topic drills**: 3–5 questions on just one topic (closures, SQL joins, …). Recommendations link straight to a drill for your weakest topic.
- **Habit tracking**: practice streak, weekly goal (set in your profile) and a 12-week activity calendar on the dashboard, plus a getting-started checklist.
- **Shareable reports**: create a read-only link for a mentor (first name and answers only; turn it off any time).
- **One-click demo**: "Try the demo" creates a throwaway account with a resume and five past interviews, deleted after a day.
- **Dark mode**, following your system setting, with a toggle in the sidebar.

## What works

- **Accounts**: register, sign in ("keep me signed in"), sign out, password reset, profile and preferences, password change, account deletion.
- **Resume**: upload PDF, DOCX or TXT (5 MB max). The server reads the text, finds skills, detects sections (summary, experience, projects, education), runs a resume checklist and compares your skills with your target role.
- **Interviews**: choose role, mode (video or voice), full interview or topic drill, experience, difficulty, number of questions, follow-ups and voice. Questions come from the database (an introduction, behavioural and technical questions at the right level, avoiding ones you saw recently), plus personalised ones when you use your resume or a job description.
  - Speak your answer (live speech-to-text in Chrome and Edge) or type it. Answers are saved to the server as you go, drafts survive a page reload, and there is a countdown with auto-finish.
  - Video mode shows your camera so it feels like a real call. **Video is never recorded or uploaded.**
- **Scoring and reports**: each answer gets a 0–100 score plus technical, communication, confidence and clarity scores, strengths, things to improve, a coaching tip, a key-point checklist and a model answer. The report adds speaking pace, filler words, follow-ups, sharing and a printable PDF export.
- **Dashboard, career and recommendations**: averages, practice time, readiness per role (70% recent scores, 30% resume skill match), streaks and goals, score-over-time chart, skills to learn, and recommendations (drills, retries, resume fixes) you can mark as done. Drills and retries count as practice but don't change your average or readiness.
- **Admin panel**: platform stats (demo accounts excluded), user search, suspend/reactivate, grant admin, live interview monitoring, add/edit roles, add/disable questions with optional model answers.

### How answers are scored, and where Claude helps

With `ANTHROPIC_API_KEY` set, Claude (model `claude-opus-5-5`, change with `CLAUDE_MODEL`):
- scores the whole interview and writes the feedback and model answers,
- decides whether an answer needs a follow-up question and writes it,
- writes the personalised questions from your resume and the job description.

**Without a key**, or if a Claude call fails or declines, built-in rules take over for each of these: a scorer based on keyword coverage, answer length, STAR structure, examples, filler words, hedging and pace; rule-based follow-ups (missing example, missing result, missing key point); and template questions built from your resume lines and the job description's skills, with an answer outline instead of a written model answer. The built-in scorer checks the shape of an answer, not whether it is correct. Each report says which scorer was used.

### Speaking your answers

Live transcription uses the browser's speech recognition. **Use Google Chrome or Microsoft Edge.** By default they send audio to their online speech service. If that service can't be reached (firewall, VPN, school or company network), recent versions (Chrome 139+) switch to **on-device transcription**, offering a one-time language download if needed. Browsers without a speech service, such as VS Code's built-in browser, other Electron apps and Brave, are detected and fall back to typing. Questions are read aloud with the browser's built-in voices, which works in most browsers.

Check which version is running at `/healthz`.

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
| demo@preppilot.example | demo12345 | Candidate with a resume and 5 past interviews |
| admin@preppilot.example | admin12345 | Admin |

To make your own account an admin: register, then run `npm run make-admin -- you@example.com`.

### Settings

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `DB_FILE` | `data/preppilot.db` | SQLite database file |
| `ANTHROPIC_API_KEY` | not set | Use Claude for scoring, follow-ups and personalised questions |
| `CLAUDE_MODEL` | `claude-opus-5-5` | Model used for scoring, follow-ups and personalised questions |
| `NODE_ENV=production` | | Secure cookies, trusts one proxy hop, hides reset links |
| `SHOW_RESET_LINKS=1` | | Show password-reset links on screen in production (no email service yet) |
| `SEED_DEMO=1` | | Recreate the demo accounts on every start |
| `DEMO_ENABLED=0` | | Turn off the one-click "Try the demo" button |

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
    model-answers.js  model answers for the built-in question bank
    ai.js          Claude calls: scoring, follow-ups, personalised questions
    tailor.js      rule-based follow-ups and personalised questions (no API key needed)
    evaluator.js   answer scoring (Claude, with the rule-based fallback), key-point coverage
    insights.js    dashboard, streaks, career and recommendation calculations
    demo.js        demo accounts (seed script and one-click demo)
  public/          the frontend (one HTML page + one script per screen)
    js/app.js      shared API client, app shell, theme, icons and charts
    js/theme.js    applies light/dark theme before the page paints
    shared.html    public read-only report for share links
    css/style.css  design system
  scripts/         seed-demo.js, make-admin.js
  test/            API tests (node --test)
```

## Security

- Passwords hashed with scrypt. Sessions are random IDs in HttpOnly, SameSite=Lax cookies (Secure in production).
- Every state-changing API call must send an `X-PrepPilot: 1` header (blocks cross-site form posts).
- Every query is scoped to the signed-in user; tests check users can't read each other's interviews.
- Strict Content-Security-Policy; all user text is escaped before display.
- Share links are random 18-byte tokens, show only the first name, and can be turned off. Prompts to Claude treat resume, job description and answers as data, not instructions.
- Rate limits on sign-in, sign-up, demo accounts and password reset. Suspending a user signs them out everywhere.
