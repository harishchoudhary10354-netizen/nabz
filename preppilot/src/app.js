'use strict';
const path = require('node:path');
const express = require('express');
const U = require('./util');
const resumeLib = require('./resume');
const { evaluate } = require('./evaluator');
const insights = require('./insights');
const ai = require('./ai');
const tailor = require('./tailor');
const demo = require('./demo');

const SESSION_DAYS = 30;
const COOKIE = 'pp_sid';
const CSRF_HEADER = 'x-preppilot';
const EXPERIENCE = ['Fresher', '0–1 years', '1–3 years', '3–5 years', '5+ years'];
const DIFFICULTY = ['beginner', 'intermediate', 'advanced'];

function createApp(db, { secureCookies = false, trustProxy = false, showResetLinks = !secureCookies, log = console, rateLimitScale = 1, demoEnabled = true } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', 1);

  const loginLimit = U.limiter({ windowMs: 15 * 60e3, max: 20 * rateLimitScale });
  const signupLimit = U.limiter({ windowMs: 60 * 60e3, max: 10 * rateLimitScale });
  const resetLimit = U.limiter({ windowMs: 60 * 60e3, max: 5 * rateLimitScale });
  const demoLimit = U.limiter({ windowMs: 60 * 60e3, max: 10 * rateLimitScale });

  // An evaluation that was running when the server stopped is retried from the start.
  db.prepare("UPDATE interviews SET status = 'in_progress' WHERE status = 'evaluating'").run();

  const q = {
    session: db.prepare(`SELECT s.id sid, s.expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id
                         WHERE s.id = ? AND u.status = 'active'`),
    newSession: db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)'),
    touchSession: db.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?'),
    delSession: db.prepare('DELETE FROM sessions WHERE id = ?'),
    purgeSessions: db.prepare('DELETE FROM sessions WHERE expires_at < ?'),
    seen: db.prepare("UPDATE users SET last_seen_at = datetime('now') WHERE id = ?"),
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    user: db.prepare('SELECT * FROM users WHERE id = ?'),
    role: db.prepare('SELECT * FROM job_roles WHERE id = ?'),
    interview: db.prepare('SELECT * FROM interviews WHERE id = ? AND user_id = ?'),
    answers: db.prepare('SELECT * FROM answers WHERE interview_id = ? ORDER BY position'),
    latestResume: db.prepare('SELECT * FROM resumes WHERE user_id = ? ORDER BY id DESC LIMIT 1'),
  };
  const housekeeping = () => {
    q.purgeSessions.run(Date.now());
    db.prepare('DELETE FROM password_resets WHERE expires_at < ?').run(Date.now());
    demo.purgeDemoUsers(db);
  };
  housekeeping();
  setInterval(housekeeping, 3600e3).unref();

  // ---------- middleware ----------
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=()',
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    });
    next();
  });

  function readCookie(req, name) {
    for (const part of (req.headers.cookie || '').split(';')) {
      const i = part.indexOf('=');
      if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
    }
    return null;
  }
  function startSession(res, userId, remember = true) {
    const id = U.randomId(32);
    const days = remember ? SESSION_DAYS : 1;
    q.newSession.run(id, userId, Date.now() + days * 864e5);
    res.cookie(COOKIE, id, { httpOnly: true, sameSite: 'lax', secure: secureCookies, path: '/', ...(remember ? { maxAge: days * 864e5 } : {}) });
  }
  app.use((req, _res, next) => {
    const sid = readCookie(req, COOKIE);
    if (sid) {
      const s = q.session.get(sid);
      if (s && s.expires_at > Date.now()) {
        req.user = s;
        // Slide the expiry of long sessions forward, at most once a day.
        if (s.expires_at - Date.now() > 2 * 864e5 && s.expires_at - Date.now() < (SESSION_DAYS - 1) * 864e5) {
          q.touchSession.run(Date.now() + SESSION_DAYS * 864e5, sid);
          q.seen.run(s.id);
        }
      }
    }
    next();
  });

  // CSRF: browsers can't add a custom header to a cross-site form post.
  app.use('/api', (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.get(CSRF_HEADER) !== '1') return res.status(403).json({ error: 'Missing request header' });
    next();
  });
  const jsonBody = express.json({ limit: '200kb' });
  const auth = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Please sign in' });
  const admin = (req, res, next) => !req.user ? res.status(401).json({ error: 'Please sign in' }) : req.user.is_admin ? next() : res.status(403).json({ error: 'Admins only' });
  const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
  const ip = req => req.ip || req.socket.remoteAddress;

  const publicUser = u => ({
    id: u.id, firstName: u.first_name, lastName: u.last_name, email: u.email,
    targetRoleId: u.target_role_id, experience: u.experience, difficulty: u.difficulty,
    isAdmin: !!u.is_admin, isDemo: !!u.is_demo, weeklyGoal: u.weekly_goal, createdAt: u.created_at,
  });
  const activeRoleId = v => {
    const id = U.int(v, { min: 1, name: 'Role', optional: true });
    if (id == null) return null;
    const r = q.role.get(id);
    if (!r || !r.active) throw U.bad('Choose a role from the list');
    return id;
  };

  // ---------- auth ----------
  app.post('/api/auth/register', jsonBody, (req, res) => {
    if (!signupLimit(ip(req))) return res.status(429).json({ error: 'Too many sign-ups from this network. Try again later.' });
    const b = req.body || {};
    const first = U.str(b.firstName, { max: 60, required: true, name: 'First name' });
    const last = U.str(b.lastName, { max: 60, name: 'Last name' });
    const email = U.email(b.email);
    const pw = U.password(b.password);
    const roleId = activeRoleId(b.targetRoleId);
    if (q.userByEmail.get(email)) return res.status(409).json({ error: 'An account with this email already exists. Sign in instead.' });
    const id = Number(db.prepare('INSERT INTO users (first_name, last_name, email, pass_hash, target_role_id) VALUES (?, ?, ?, ?, ?)')
      .run(first, last, email, U.hashPassword(pw), roleId).lastInsertRowid);
    startSession(res, id);
    res.status(201).json({ user: publicUser(q.user.get(id)) });
  });

  app.post('/api/auth/login', jsonBody, (req, res) => {
    const b = req.body || {};
    const email = String(b.email || '').trim().toLowerCase();
    if (!loginLimit(ip(req)) || !loginLimit(`e:${email}`)) return res.status(429).json({ error: 'Too many attempts. Wait 15 minutes and try again.' });
    const u = q.userByEmail.get(email);
    if (!u || !U.checkPassword(String(b.password || ''), u.pass_hash)) return res.status(401).json({ error: 'Email or password is incorrect' });
    if (u.status !== 'active') return res.status(403).json({ error: 'This account is suspended. Contact the administrator.' });
    startSession(res, u.id, b.remember !== false);
    q.seen.run(u.id);
    res.json({ user: publicUser(u) });
  });

  // One click: a throwaway account with sample interviews, deleted after a day.
  app.post('/api/auth/demo', (req, res) => {
    if (!demoEnabled) return res.status(404).json({ error: 'The demo is not available on this site' });
    if (!demoLimit(ip(req))) return res.status(429).json({ error: 'Too many demo accounts from this network. Try again later.' });
    const id = db.transaction(() => demo.createDemoUser(db, { email: `demo-${U.randomId(6)}@demo.preppilot.example`, pw: U.randomId(16), isDemo: true }))();
    startSession(res, id, false);
    res.status(201).json({ user: publicUser(q.user.get(id)) });
  });

  app.post('/api/auth/logout', (req, res) => {
    if (req.user) q.delSession.run(req.user.sid);
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  app.post('/api/auth/forgot', jsonBody, (req, res) => {
    if (!resetLimit(ip(req))) return res.status(429).json({ error: 'Too many requests. Try again later.' });
    const email = U.email(req.body?.email);
    const u = q.userByEmail.get(email);
    const out = { ok: true, message: 'If an account exists for that email, a reset link has been created.' };
    if (u && u.status === 'active') {
      const token = U.randomId(32);
      db.prepare('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(U.sha256(token), u.id, Date.now() + 3600e3);
      const link = `/reset-password.html?token=${token}`;
      // No email service is configured: the link is written to the server log, and shown on screen outside production.
      log.log?.(`Password reset link for ${email}: ${link}`);
      if (showResetLinks) out.resetLink = link;
    }
    res.json(out);
  });

  app.post('/api/auth/reset', jsonBody, (req, res) => {
    const token = String(req.body?.token || '');
    const pw = U.password(req.body?.password);
    const row = db.prepare('SELECT * FROM password_resets WHERE token_hash = ? AND expires_at > ?').get(U.sha256(token), Date.now());
    if (!row) return res.status(400).json({ error: 'This reset link is invalid or has expired. Request a new one.' });
    db.transaction(() => {
      db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(U.hashPassword(pw), row.user_id);
      db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(row.user_id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.user_id);
    })();
    res.json({ ok: true });
  });

  // ---------- profile ----------
  app.get('/api/me', auth, (req, res) => res.json({ user: publicUser(req.user) }));
  // For public pages: who is signed in, without a 401 when nobody is.
  app.get('/api/session', (req, res) => res.json({ user: req.user ? publicUser(req.user) : null }));

  app.put('/api/me', auth, jsonBody, (req, res) => {
    const b = req.body || {};
    const email = U.email(b.email);
    const other = q.userByEmail.get(email);
    if (other && other.id !== req.user.id) return res.status(409).json({ error: 'Another account already uses that email' });
    if (req.user.is_demo && email !== req.user.email) return res.status(400).json({ error: 'Create a free account to change the email address' });
    db.prepare('UPDATE users SET first_name = ?, last_name = ?, email = ?, target_role_id = ?, experience = ?, difficulty = ?, weekly_goal = ? WHERE id = ?').run(
      U.str(b.firstName, { max: 60, required: true, name: 'First name' }),
      U.str(b.lastName, { max: 60, name: 'Last name' }),
      email, activeRoleId(b.targetRoleId),
      U.oneOf(b.experience ?? req.user.experience, EXPERIENCE, 'Experience'),
      U.oneOf(b.difficulty ?? req.user.difficulty, DIFFICULTY, 'Difficulty'),
      U.int(b.weeklyGoal ?? req.user.weekly_goal, { min: 1, max: 14, name: 'Weekly goal' }),
      req.user.id);
    res.json({ user: publicUser(q.user.get(req.user.id)) });
  });

  app.put('/api/me/password', auth, jsonBody, (req, res) => {
    if (req.user.is_demo) return res.status(400).json({ error: 'Demo accounts have no password. Create a free account instead.' });
    if (!U.checkPassword(String(req.body?.current || ''), req.user.pass_hash)) return res.status(400).json({ error: 'Current password is incorrect' });
    const pw = U.password(req.body?.next);
    db.transaction(() => {
      db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(U.hashPassword(pw), req.user.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(req.user.id, req.user.sid);
    })();
    res.json({ ok: true });
  });

  app.delete('/api/me', auth, jsonBody, (req, res) => {
    if (!req.user.is_demo && !U.checkPassword(String(req.body?.password || ''), req.user.pass_hash)) return res.status(400).json({ error: 'Password is incorrect' });
    db.prepare('DELETE FROM users WHERE id = ?').run(req.user.id);
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  app.get('/api/options', (_req, res) => {
    const topics = db.prepare("SELECT role_id, topic, COUNT(*) n FROM questions WHERE active = 1 AND category = 'technical' AND topic != '' AND role_id IS NOT NULL GROUP BY role_id, topic ORDER BY topic").all();
    const roles = db.prepare('SELECT id, title, description FROM job_roles WHERE active = 1 ORDER BY title').all()
      .map(r => ({ ...r, topics: topics.filter(t => t.role_id === r.id).map(t => ({ topic: t.topic, questions: t.n })) }));
    res.json({ roles, experience: EXPERIENCE, difficulty: DIFFICULTY, ai: ai.available(), demo: demoEnabled });
  });

  // ---------- resume ----------
  const resumeView = (r, user) => {
    if (!r) return null;
    const skills = U.json(r.skills, []), sections = U.json(r.sections, {});
    const role = user.target_role_id ? q.role.get(user.target_role_id) : null;
    const sm = role ? insights.skillMatch({ ...role, skills: U.json(role.skills, []) }, { skills }) : null;
    return {
      id: r.id, filename: r.filename, size: r.size, mime: r.mime, uploadedAt: r.uploaded_at,
      skills, sections, review: resumeLib.review(r.text, sections),
      targetRole: role?.title || null, match: sm?.match ?? null, missingSkills: sm?.missing || [], haveSkills: sm?.have || [],
    };
  };
  app.get('/api/resume', auth, (req, res) => res.json({ resume: resumeView(q.latestResume.get(req.user.id), req.user) }));

  app.post('/api/resume', auth, express.raw({ type: () => true, limit: resumeLib.MAX_BYTES + 1024 }), wrap(async (req, res) => {
    let rawName = req.get('x-filename') || '';
    try { rawName = decodeURIComponent(rawName); } catch { /* keep as sent */ }
    const filename = U.str(rawName, { max: 200, required: true, name: 'File name' }).replace(/[\\/]/g, '_');
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const a = await resumeLib.analyse(filename, buf);
    db.transaction(() => {
      db.prepare('DELETE FROM resumes WHERE user_id = ?').run(req.user.id); // keep only the latest
      db.prepare('INSERT INTO resumes (user_id, filename, mime, size, data, text, skills, sections) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(req.user.id, filename, a.mime, buf.length, buf, a.text, JSON.stringify(a.skills), JSON.stringify(a.sections));
    })();
    res.status(201).json({ resume: resumeView(q.latestResume.get(req.user.id), req.user) });
  }));

  app.get('/api/resume/file', auth, (req, res) => {
    const r = q.latestResume.get(req.user.id);
    if (!r) return res.status(404).json({ error: 'No resume uploaded' });
    res.set({ 'Content-Type': r.mime, 'Content-Disposition': `attachment; filename="${r.filename.replace(/[^\w.\- ]/g, '_')}"` });
    res.send(Buffer.from(r.data));
  });

  app.delete('/api/resume', auth, (req, res) => {
    db.prepare('DELETE FROM resumes WHERE user_id = ?').run(req.user.id);
    res.json({ ok: true });
  });

  // ---------- interviews ----------
  function pickQuestions(userId, roleId, difficulty, count, focus = '') {
    const levels = { beginner: ['beginner', 'intermediate'], intermediate: DIFFICULTY, advanced: ['intermediate', 'advanced'] }[difficulty];
    const recent = new Set(db.prepare(`SELECT a.question_id FROM answers a JOIN interviews i ON i.id = a.interview_id
      WHERE i.user_id = ? AND a.question_id IS NOT NULL ORDER BY i.started_at DESC LIMIT 40`).all(userId).map(r => r.question_id));
    const shuffle = xs => { for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [xs[i], xs[j]] = [xs[j], xs[i]]; } return xs; };
    // Prefer questions at the right level the user hasn't seen lately, then fill from the rest.
    const rank = qs => [...shuffle(qs.filter(x => levels.includes(x.difficulty) && !recent.has(x.id))), ...shuffle(qs.filter(x => levels.includes(x.difficulty) && recent.has(x.id))), ...shuffle(qs.filter(x => !levels.includes(x.difficulty)))];
    const tech = rank(db.prepare("SELECT * FROM questions WHERE role_id = ? AND active = 1 AND category = 'technical'").all(roleId));
    // Topic drill: technical questions on one topic only, hardest last.
    if (focus) {
      const order = { beginner: 0, intermediate: 1, advanced: 2 };
      return tech.filter(x => x.topic === focus).slice(0, count).sort((a, b) => order[a.difficulty] - order[b.difficulty]);
    }
    const beh = rank(db.prepare("SELECT * FROM questions WHERE (role_id IS NULL OR role_id = ?) AND active = 1 AND category = 'behavioural'").all(roleId));
    const intro = beh.findIndex(x => x.topic === 'Introduction');
    const opener = intro >= 0 ? beh.splice(intro, 1) : [];
    const nBeh = Math.max(1, Math.round(count * 0.3)) - opener.length;
    const middle = [...beh.slice(0, Math.max(0, nBeh)), ...tech.slice(0, count - opener.length - Math.max(0, nBeh))];
    let picked = [...opener, ...shuffle(middle)];
    if (picked.length < count) picked = [...picked, ...[...beh.slice(nBeh), ...tech.slice(count)].filter(x => !picked.includes(x))].slice(0, count);
    return picked.slice(0, count);
  }

  // For a retry: the earlier attempt at the same question, to compare against.
  const retrySource = iv => {
    if (!iv.retry_of_answer) return null;
    const a = db.prepare(`SELECT a.id, a.score, a.answer, a.interview_id, i.completed_at FROM answers a JOIN interviews i ON i.id = a.interview_id
      WHERE a.id = ? AND i.user_id = ?`).get(iv.retry_of_answer, iv.user_id);
    return a && { answerId: a.id, interviewId: a.interview_id, score: a.score, answer: a.answer, date: a.completed_at };
  };
  const interviewView = (iv, answers, { withFeedback = false, shared = false } = {}) => ({
    id: shared ? undefined : iv.id, roleId: iv.role_id, roleTitle: iv.role_title, mode: iv.mode, experience: iv.experience, difficulty: iv.difficulty,
    kind: iv.kind, focus: iv.focus, followups: !!iv.followups, hasJobDescription: !!iv.job_description,
    status: iv.status, timeLimitSec: iv.time_limit_sec, startedAt: iv.started_at, completedAt: iv.completed_at, durationSec: iv.duration_sec,
    score: iv.score, scores: U.json(iv.scores, {}), metrics: U.json(iv.metrics, {}), summary: iv.summary, evaluator: iv.evaluator,
    serverNow: Date.now(),
    ...(shared ? {} : { shareToken: iv.share_token || null, retryOf: retrySource(iv) }),
    questions: answers.map(a => ({
      position: a.position, text: a.question, category: a.category, topic: a.topic, source: a.source,
      answer: a.answer, durationSec: a.duration_sec, skipped: !!a.skipped, answered: a.answered_at != null,
      followupQ: a.followup_q || null, followupA: a.followup_a, followupDone: !!a.followup_done,
      ...(shared ? {} : { answerId: a.id }),
      ...(withFeedback ? { score: a.score, feedback: U.json(a.feedback, {}), modelAnswer: a.model_answer || U.json(a.feedback, {}).modelAnswer || '' } : {}),
    })),
  });
  const loadInterview = req => {
    const iv = q.interview.get(U.int(req.params.id, { min: 1, name: 'Interview' }), req.user.id);
    if (!iv) throw new U.HttpError(404, 'Interview not found');
    return iv;
  };

  function insertInterview(userId, iv, qs) {
    return db.transaction(() => {
      // Only one interview runs at a time.
      db.prepare("UPDATE interviews SET status = 'abandoned' WHERE user_id = ? AND status = 'in_progress'").run(userId);
      const newId = Number(db.prepare(`INSERT INTO interviews (user_id, role_id, role_title, mode, experience, difficulty, time_limit_sec, started_at, kind, focus, job_description, followups, retry_of_answer)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(userId, iv.roleId, iv.roleTitle, iv.mode, iv.experience, iv.difficulty, qs.length * (iv.followups ? 210 : 150), Date.now(),
          iv.kind, iv.focus || '', iv.jobDescription || '', iv.followups ? 1 : 0, iv.retryOf ?? null).lastInsertRowid);
      const ins = db.prepare('INSERT INTO answers (interview_id, position, question_id, question, category, topic, keywords, source, model_answer) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      qs.forEach((x, i) => ins.run(newId, i + 1, x.id ?? null, x.text, x.category, x.topic || '', typeof x.keywords === 'string' ? x.keywords : JSON.stringify(x.keywords || []), x.source || 'bank', x.model_answer || ''));
      return newId;
    })();
  }

  app.post('/api/interviews', auth, jsonBody, wrap(async (req, res) => {
    const b = req.body || {};
    const roleId = activeRoleId(b.roleId);
    if (!roleId) throw U.bad('Choose a job role');
    const role = q.role.get(roleId);
    const mode = U.oneOf(b.mode, ['video', 'voice'], 'Mode');
    const experience = U.oneOf(b.experience ?? req.user.experience, EXPERIENCE, 'Experience');
    const difficulty = U.oneOf(b.difficulty ?? req.user.difficulty, DIFFICULTY, 'Difficulty');
    const count = U.int(b.count ?? 8, { min: 3, max: 12, name: 'Number of questions' });
    const focus = U.str(b.focus, { max: 40, name: 'Topic' });
    const jobDescription = U.str(b.jobDescription, { max: 8000, name: 'Job description' });
    const useResume = b.useResume === true;
    const followups = b.followups !== false;
    const resume = useResume ? q.latestResume.get(req.user.id) : null;
    if (useResume && !resume) throw U.bad('Upload your resume first, or switch off “Use my resume”');

    let qs;
    if (focus) {
      qs = pickQuestions(req.user.id, roleId, difficulty, count, focus);
      if (qs.length < 2) throw U.bad('There are not enough questions on that topic yet');
    } else {
      qs = pickQuestions(req.user.id, roleId, difficulty, count);
      if (qs.length < 3) throw U.bad('This role does not have enough questions yet');
      if (resume || jobDescription) {
        // Up to half the interview is written for this candidate; the opener and the rest come from the bank.
        const want = Math.max(1, Math.floor(count / 2));
        const resumeData = resume && { text: resume.text, skills: U.json(resume.skills, []), sections: U.json(resume.sections, {}) };
        const custom = await ai.tailoredQuestions({ roleTitle: role.title, experience, difficulty, resumeText: resumeData?.text, jobDescription, count: want }, log)
          || tailor.ruleTailored({ resume: resumeData, jobDescription, roleSkills: U.json(role.skills, []), count: want });
        if (custom.length) {
          const [opener, ...rest] = qs;
          qs = [opener, ...custom, ...rest].slice(0, Math.max(count, 1 + custom.length));
        }
      }
    }
    const id = insertInterview(req.user.id, { roleId, roleTitle: role.title, mode, experience, difficulty, kind: focus ? 'drill' : 'full', focus, jobDescription, followups }, qs);
    res.status(201).json({ interview: interviewView(q.interview.get(id, req.user.id), q.answers.all(id)) });
  }));

  // Try one question again; the report then compares both attempts.
  app.post('/api/interviews/retry', auth, jsonBody, (req, res) => {
    const answerId = U.int(req.body?.answerId, { min: 1, name: 'Question' });
    const a = db.prepare(`SELECT a.*, i.role_id, i.role_title, i.experience, i.difficulty, i.mode, i.followups FROM answers a JOIN interviews i ON i.id = a.interview_id
      WHERE a.id = ? AND i.user_id = ? AND i.status = 'completed'`).get(answerId, req.user.id);
    if (!a) return res.status(404).json({ error: 'Question not found' });
    const mode = req.body?.mode ? U.oneOf(req.body.mode, ['video', 'voice'], 'Mode') : a.mode;
    // Point the retry at the first attempt, so repeated retries all compare with the original.
    const root = db.prepare('SELECT i.retry_of_answer FROM interviews i WHERE i.id = ?').get(a.interview_id).retry_of_answer || a.id;
    const id = insertInterview(req.user.id, { roleId: a.role_id, roleTitle: a.role_title, mode, experience: a.experience, difficulty: a.difficulty, kind: 'retry', followups: !!a.followups, retryOf: root },
      [{ id: a.question_id, text: a.question, category: a.category, topic: a.topic, keywords: a.keywords, source: a.source, model_answer: a.model_answer }]);
    res.status(201).json({ interview: interviewView(q.interview.get(id, req.user.id), q.answers.all(id)) });
  });

  app.get('/api/interviews', auth, (req, res) => {
    const rows = db.prepare("SELECT * FROM interviews WHERE user_id = ? AND status != 'abandoned' ORDER BY started_at DESC LIMIT 200").all(req.user.id);
    res.json({ interviews: rows.map(r => ({ id: r.id, roleTitle: r.role_title, mode: r.mode, kind: r.kind, focus: r.focus, status: r.status, startedAt: r.started_at, completedAt: r.completed_at, durationSec: r.duration_sec, score: r.score })) });
  });

  app.get('/api/interviews/:id', auth, (req, res) => {
    const iv = loadInterview(req);
    res.json({ interview: interviewView(iv, q.answers.all(iv.id), { withFeedback: iv.status === 'completed' }) });
  });

  app.put('/api/interviews/:id/answers/:pos', auth, jsonBody, wrap(async (req, res) => {
    const iv = loadInterview(req);
    if (iv.status !== 'in_progress') return res.status(409).json({ error: 'This interview has already ended' });
    const pos = U.int(req.params.pos, { min: 1, max: 50, name: 'Question' });
    const skipped = req.body?.skipped === true;
    const answer = skipped ? '' : U.str(req.body?.answer, { max: 8000, name: 'Answer' });
    const duration = U.int(req.body?.durationSec ?? 0, { min: 0, max: 3600, name: 'Duration' });
    const row = db.prepare('SELECT * FROM answers WHERE interview_id = ? AND position = ?').get(iv.id, pos);
    if (!row) return res.status(404).json({ error: 'Question not found' });
    db.prepare('UPDATE answers SET answer = ?, duration_sec = ?, skipped = ?, answered_at = ? WHERE id = ?')
      .run(answer, duration, skipped ? 1 : 0, Date.now(), row.id);
    // The client asks for a follow-up only when the candidate submits (not for autosaves).
    let followup = null;
    // Like a real interviewer, follow up on at most about half the questions.
    const asked = db.prepare("SELECT COUNT(*) n, (SELECT COUNT(*) FROM answers WHERE interview_id = ?) total FROM answers WHERE interview_id = ? AND followup_q != ''").get(iv.id, iv.id);
    if (req.body?.final === true && iv.followups && !skipped && !row.followup_done && asked.n < Math.ceil(asked.total / 2)) {
      followup = await ai.followUp({ roleTitle: iv.role_title, question: row.question, answer }, log);
      if (followup == null) followup = tailor.ruleFollowup({ category: row.category, keywords: U.json(row.keywords, []), answer });
      db.prepare('UPDATE answers SET followup_q = ?, followup_done = ? WHERE id = ?').run(followup, followup ? 0 : 1, row.id);
    }
    res.json({ ok: true, followup: followup || null });
  }));

  app.put('/api/interviews/:id/answers/:pos/followup', auth, jsonBody, (req, res) => {
    const iv = loadInterview(req);
    if (iv.status !== 'in_progress') return res.status(409).json({ error: 'This interview has already ended' });
    const pos = U.int(req.params.pos, { min: 1, max: 50, name: 'Question' });
    const skipped = req.body?.skipped === true;
    const answer = skipped ? '' : U.str(req.body?.answer, { max: 4000, name: 'Answer' });
    const duration = U.int(req.body?.durationSec ?? 0, { min: 0, max: 1800, name: 'Duration' });
    const r = db.prepare("UPDATE answers SET followup_a = ?, followup_sec = ?, followup_done = ? WHERE interview_id = ? AND position = ? AND followup_q != ''")
      .run(answer, duration, req.body?.final === false ? 0 : 1, iv.id, pos);
    if (!r.changes) return res.status(404).json({ error: 'There is no follow-up for this question' });
    res.json({ ok: true });
  });

  app.post('/api/interviews/:id/finish', auth, wrap(async (req, res) => {
    const iv = loadInterview(req);
    if (iv.status === 'completed') return res.json({ interview: interviewView(iv, q.answers.all(iv.id), { withFeedback: true }) });
    if (iv.status === 'evaluating') return res.status(202).json({ status: 'evaluating' });
    if (iv.status !== 'in_progress') return res.status(409).json({ error: 'This interview was cancelled' });
    const claimed = db.prepare("UPDATE interviews SET status = 'evaluating' WHERE id = ? AND status = 'in_progress'").run(iv.id).changes;
    if (!claimed) return res.status(202).json({ status: 'evaluating' });
    const answers = q.answers.all(iv.id).map(a => ({ ...a, keywords: U.json(a.keywords, []) }));
    // Unanswered questions count as skipped.
    for (const a of answers) if (a.answered_at == null) a.skipped = 1;
    let result;
    try {
      result = await evaluate(iv, answers, { log });
    } catch (e) {
      db.prepare("UPDATE interviews SET status = 'in_progress' WHERE id = ?").run(iv.id);
      throw e;
    }
    const now = Date.now();
    db.transaction(() => {
      const upd = db.prepare('UPDATE answers SET score = ?, skipped = ?, feedback = ? WHERE interview_id = ? AND position = ?');
      answers.forEach((a, i) => {
        const r = result.results[i];
        upd.run(r.score, a.skipped ? 1 : 0, JSON.stringify({ scores: r.scores, metrics: r.metrics, strengths: r.strengths, improvements: r.improvements, tip: r.tip, covered: r.covered, modelAnswer: r.modelAnswer }), iv.id, a.position);
      });
      db.prepare("UPDATE interviews SET status = 'completed', completed_at = ?, duration_sec = ?, score = ?, scores = ?, metrics = ?, summary = ?, evaluator = ? WHERE id = ?")
        .run(now, Math.min(Math.round((now - iv.started_at) / 1000), iv.time_limit_sec + 600), result.score, JSON.stringify(result.scores), JSON.stringify(result.metrics), result.summary, result.evaluator, iv.id);
    })();
    res.json({ interview: interviewView(q.interview.get(iv.id, req.user.id), q.answers.all(iv.id), { withFeedback: true }) });
  }));

  // Read-only share links for a finished report.
  app.post('/api/interviews/:id/share', auth, (req, res) => {
    const iv = loadInterview(req);
    if (iv.status !== 'completed') return res.status(409).json({ error: 'Finish the interview before sharing it' });
    const token = iv.share_token || U.randomId(18);
    db.prepare('UPDATE interviews SET share_token = ? WHERE id = ?').run(token, iv.id);
    res.json({ token, url: `/shared?t=${token}` });
  });
  app.delete('/api/interviews/:id/share', auth, (req, res) => {
    const iv = loadInterview(req);
    db.prepare('UPDATE interviews SET share_token = NULL WHERE id = ?').run(iv.id);
    res.json({ ok: true });
  });
  app.get('/api/shared/:token', (req, res) => {
    const token = String(req.params.token || '');
    const iv = token.length >= 16 && db.prepare("SELECT i.*, u.first_name FROM interviews i JOIN users u ON u.id = i.user_id WHERE i.share_token = ? AND i.status = 'completed'").get(token);
    if (!iv) return res.status(404).json({ error: 'This link is invalid or has been turned off' });
    res.set('Cache-Control', 'no-store');
    res.json({ candidate: iv.first_name, interview: interviewView(iv, q.answers.all(iv.id), { withFeedback: true, shared: true }) });
  });

  app.delete('/api/interviews/:id', auth, (req, res) => {
    const iv = loadInterview(req);
    if (iv.status === 'evaluating') return res.status(409).json({ error: 'This interview is being scored. Try again in a moment.' });
    if (iv.status === 'in_progress') db.prepare("UPDATE interviews SET status = 'abandoned' WHERE id = ?").run(iv.id);
    else db.prepare('DELETE FROM interviews WHERE id = ?').run(iv.id);
    res.json({ ok: true });
  });

  // ---------- insights ----------
  const tz = req => U.int(req.query.tz ?? 0, { min: -840, max: 840, name: 'Time zone' });
  app.get('/api/dashboard', auth, (req, res) => res.json(insights.dashboard(db, req.user.id, { tzOffset: tz(req) })));
  app.get('/api/career', auth, (req, res) => res.json(insights.career(db, req.user.id)));
  app.get('/api/recommendations', auth, (req, res) => res.json({ recommendations: insights.recommendations(db, req.user.id) }));
  app.post('/api/recommendations/done', auth, jsonBody, (req, res) => {
    const key = U.str(req.body?.key, { max: 200, required: true, name: 'Recommendation' });
    if (req.body?.done === false) db.prepare('DELETE FROM completed_recommendations WHERE user_id = ? AND rec_key = ?').run(req.user.id, key);
    else db.prepare('INSERT OR IGNORE INTO completed_recommendations (user_id, rec_key) VALUES (?, ?)').run(req.user.id, key);
    res.json({ ok: true });
  });

  // ---------- admin ----------
  app.get('/api/admin/stats', admin, (_req, res) => {
    const one = (sql, ...a) => db.prepare(sql).get(...a);
    const month = Date.now() - 30 * 864e5;
    res.json({
      users: one('SELECT COUNT(*) n FROM users WHERE is_demo = 0').n,
      newUsers30d: one("SELECT COUNT(*) n FROM users WHERE is_demo = 0 AND created_at >= datetime('now', '-30 days')").n,
      demoUsers: one('SELECT COUNT(*) n FROM users WHERE is_demo = 1').n,
      interviews30d: one('SELECT COUNT(*) n FROM interviews WHERE started_at >= ?', month).n,
      completed30d: one("SELECT COUNT(*) n FROM interviews WHERE status = 'completed' AND completed_at >= ?", month).n,
      averageScore: one("SELECT ROUND(AVG(score)) s FROM interviews WHERE status = 'completed' AND completed_at >= ?", month).s,
      activeNow: one("SELECT COUNT(DISTINCT user_id) n FROM interviews WHERE status = 'in_progress' AND started_at + time_limit_sec * 1000 > ?", Date.now()).n,
      recentUsers: db.prepare(`SELECT u.id, u.first_name, u.last_name, u.email, u.status, u.created_at, r.title role,
          (SELECT COUNT(*) FROM interviews i WHERE i.user_id = u.id AND i.status = 'completed') interviews
        FROM users u LEFT JOIN job_roles r ON r.id = u.target_role_id WHERE u.is_demo = 0 ORDER BY u.id DESC LIMIT 6`).all(),
    });
  });

  app.get('/api/admin/users', admin, (req, res) => {
    const s = `%${U.str(req.query.q, { max: 100 })}%`;
    res.json({ users: db.prepare(`SELECT u.id, u.first_name, u.last_name, u.email, u.status, u.is_admin, u.created_at, u.last_seen_at, r.title role,
        (SELECT COUNT(*) FROM interviews i WHERE i.user_id = u.id AND i.status = 'completed') interviews,
        (SELECT ROUND(AVG(score)) FROM interviews i WHERE i.user_id = u.id AND i.status = 'completed') avg_score
      FROM users u LEFT JOIN job_roles r ON r.id = u.target_role_id
      WHERE u.is_demo = 0 AND (u.first_name || ' ' || u.last_name LIKE ? OR u.email LIKE ?) ORDER BY u.id DESC LIMIT 500`).all(s, s) });
  });

  app.patch('/api/admin/users/:id', admin, jsonBody, (req, res) => {
    const id = U.int(req.params.id, { min: 1, name: 'User' });
    const u = q.user.get(id);
    if (!u) return res.status(404).json({ error: 'User not found' });
    if (id === req.user.id) return res.status(400).json({ error: 'You cannot change your own account here' });
    const b = req.body || {};
    db.transaction(() => {
      if (b.status !== undefined) {
        db.prepare('UPDATE users SET status = ? WHERE id = ?').run(U.oneOf(b.status, ['active', 'suspended'], 'Status'), id);
        if (b.status === 'suspended') db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
      }
      if (b.isAdmin !== undefined) db.prepare('UPDATE users SET is_admin = ? WHERE id = ?').run(b.isAdmin ? 1 : 0, id);
    })();
    res.json({ ok: true });
  });

  app.get('/api/admin/interviews', admin, (req, res) => {
    const status = req.query.status ? U.oneOf(req.query.status, ['in_progress', 'evaluating', 'completed', 'abandoned'], 'Status') : null;
    res.json({ interviews: db.prepare(`SELECT i.id, i.role_title, i.mode, i.status, i.started_at, i.completed_at, i.score, i.time_limit_sec, i.evaluator,
        u.first_name || ' ' || u.last_name user_name, u.email,
        (SELECT COUNT(*) FROM answers a WHERE a.interview_id = i.id) total,
        (SELECT COUNT(*) FROM answers a WHERE a.interview_id = i.id AND a.answered_at IS NOT NULL) done
      FROM interviews i JOIN users u ON u.id = i.user_id WHERE (? IS NULL OR i.status = ?) ORDER BY i.started_at DESC LIMIT 300`).all(status, status),
    serverNow: Date.now() });
  });

  const roleInput = b => ({
    title: U.str(b.title, { max: 80, required: true, name: 'Title' }),
    description: U.str(b.description, { max: 300, name: 'Description' }),
    skills: JSON.stringify(U.strList(b.skills, { max: 25, itemMax: 40, name: 'Skills' })),
    active: b.active === false ? 0 : 1,
  });
  app.get('/api/admin/roles', admin, (_req, res) => {
    res.json({
      roles: db.prepare(`SELECT r.*, (SELECT COUNT(*) FROM questions q WHERE q.role_id = r.id AND q.active = 1) questions,
          (SELECT COUNT(*) FROM interviews i WHERE i.role_id = r.id) interviews FROM job_roles r ORDER BY r.title`).all()
        .map(r => ({ ...r, skills: U.json(r.skills, []) })),
      generalQuestions: db.prepare('SELECT COUNT(*) n FROM questions WHERE role_id IS NULL AND active = 1').get().n,
    });
  });
  app.post('/api/admin/roles', admin, jsonBody, (req, res) => {
    const r = roleInput(req.body || {});
    if (db.prepare('SELECT 1 FROM job_roles WHERE title = ?').get(r.title)) return res.status(409).json({ error: 'A role with that title already exists' });
    const id = db.prepare('INSERT INTO job_roles (title, description, skills, active) VALUES (?, ?, ?, ?)').run(r.title, r.description, r.skills, r.active).lastInsertRowid;
    res.status(201).json({ id: Number(id) });
  });
  app.put('/api/admin/roles/:id', admin, jsonBody, (req, res) => {
    const id = U.int(req.params.id, { min: 1, name: 'Role' });
    const r = roleInput(req.body || {});
    const dup = db.prepare('SELECT id FROM job_roles WHERE title = ?').get(r.title);
    if (dup && dup.id !== id) return res.status(409).json({ error: 'A role with that title already exists' });
    const ch = db.prepare('UPDATE job_roles SET title = ?, description = ?, skills = ?, active = ? WHERE id = ?').run(r.title, r.description, r.skills, r.active, id).changes;
    if (!ch) return res.status(404).json({ error: 'Role not found' });
    res.json({ ok: true });
  });

  const roleParam = v => v === 'general' ? null : U.int(v, { min: 1, name: 'Role' });
  app.get('/api/admin/roles/:id/questions', admin, (req, res) => {
    const rid = roleParam(req.params.id);
    res.json({ questions: db.prepare('SELECT * FROM questions WHERE role_id IS ? ORDER BY active DESC, category, difficulty, id').all(rid).map(x => ({ ...x, keywords: U.json(x.keywords, []) })) });
  });
  app.post('/api/admin/roles/:id/questions', admin, jsonBody, (req, res) => {
    const rid = roleParam(req.params.id);
    if (rid != null && !q.role.get(rid)) return res.status(404).json({ error: 'Role not found' });
    const b = req.body || {};
    const id = db.prepare('INSERT INTO questions (role_id, category, topic, difficulty, text, keywords, model_answer) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      rid, U.oneOf(b.category, ['behavioural', 'technical'], 'Category'), U.str(b.topic, { max: 40, name: 'Topic' }),
      U.oneOf(b.difficulty, DIFFICULTY, 'Difficulty'), U.str(b.text, { max: 500, required: true, name: 'Question' }),
      JSON.stringify(U.strList(b.keywords, { max: 15, itemMax: 60, name: 'Keywords' }).map(k => k.toLowerCase())),
      U.str(b.modelAnswer, { max: 2000, name: 'Model answer' })).lastInsertRowid;
    res.status(201).json({ id: Number(id) });
  });
  app.patch('/api/admin/questions/:id', admin, jsonBody, (req, res) => {
    const id = U.int(req.params.id, { min: 1, name: 'Question' });
    const b = req.body || {};
    if (!db.prepare('SELECT 1 FROM questions WHERE id = ?').get(id)) return res.status(404).json({ error: 'Question not found' });
    if (b.active !== undefined) db.prepare('UPDATE questions SET active = ? WHERE id = ?').run(b.active ? 1 : 0, id);
    if (b.modelAnswer !== undefined) db.prepare('UPDATE questions SET model_answer = ? WHERE id = ?').run(U.str(b.modelAnswer, { max: 2000, name: 'Model answer' }), id);
    res.json({ ok: true });
  });

  // ---------- pages ----------
  const VERSION = require('../package.json').version;
  app.get('/healthz', (_req, res) => res.json({ ok: true, version: VERSION }));
  app.get('/r/:token', (req, res) => res.redirect(302, `/shared?t=${encodeURIComponent(req.params.token)}`));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'], maxAge: secureCookies ? '1h' : 0 }));
  app.use((_req, res) => res.status(404).sendFile(path.join(__dirname, '..', 'public', '404.html')));

  // ---------- errors ----------
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    const status = err.status || err.statusCode || 500;
    if (status >= 500) log.error?.(err);
    const msg = status === 413 ? 'That file is too large (max 5 MB)' : status < 500 ? err.message : 'Something went wrong. Please try again.';
    if (req.path.startsWith('/api')) res.status(status).json({ error: msg });
    else res.status(status).send(msg);
  });
  return app;
}

module.exports = { createApp, EXPERIENCE, DIFFICULTY };
