'use strict';
const path = require('node:path');
const express = require('express');
const U = require('./util');
const pages = require('./pages');

const SESSION_DAYS = 30;
const COOKIE = 'nabz_sid';

function createApp(db, { secureCookies = false, trustProxy = false } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy', 1);

  const loginLimit = U.limiter({ windowMs: 15 * 60e3, max: 20 });
  const bookLimit = U.limiter({ windowMs: 60 * 60e3, max: 10 });

  // ---------- prepared statements ----------
  const q = {
    clinicById: db.prepare('SELECT * FROM clinics WHERE id = ?'),
    clinicBySlug: db.prepare('SELECT * FROM clinics WHERE slug = ?'),
    slugTaken: db.prepare('SELECT 1 FROM clinics WHERE slug = ?'),
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ? AND active = 1'),
    session: db.prepare(`SELECT s.id sid, s.expires_at, u.id uid, u.name uname, u.email, u.role, u.clinic_id
                         FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND u.active = 1`),
    newSession: db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)'),
    touchSession: db.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?'),
    delSession: db.prepare('DELETE FROM sessions WHERE id = ?'),
    purgeSessions: db.prepare('DELETE FROM sessions WHERE expires_at < ?'),
    visit: db.prepare('SELECT * FROM visits WHERE id = ? AND clinic_id = ?'),
    visitByCode: db.prepare('SELECT * FROM visits WHERE code = ?'),
    patient: db.prepare('SELECT * FROM patients WHERE id = ? AND clinic_id = ?'),
    serving: db.prepare("SELECT * FROM visits WHERE clinic_id = ? AND day = ? AND status = 'serving' LIMIT 1"),
    waiting: db.prepare("SELECT * FROM visits WHERE clinic_id = ? AND day = ? AND status = 'waiting' ORDER BY pos"),
    maxToken: db.prepare('SELECT COALESCE(MAX(token), 0) t, COALESCE(MAX(pos), 0) p FROM visits WHERE clinic_id = ? AND day = ?'),
  };
  setInterval(() => q.purgeSessions.run(Date.now()), 3600e3).unref();

  // ---------- middleware ----------
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    });
    next();
  });
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '20kb' }));

  function readCookie(req, name) {
    const raw = req.headers.cookie || '';
    for (const part of raw.split(';')) {
      const i = part.indexOf('=');
      if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
    }
    return null;
  }
  function setSession(res, userId) {
    const id = U.randomId(32);
    q.newSession.run(id, userId, Date.now() + SESSION_DAYS * 864e5);
    res.cookie(COOKIE, id, { httpOnly: true, sameSite: 'lax', secure: secureCookies, maxAge: SESSION_DAYS * 864e5, path: '/' });
  }
  function loadUser(req, _res, next) {
    const sid = readCookie(req, COOKIE);
    if (sid) {
      const s = q.session.get(sid);
      if (s && s.expires_at > Date.now()) {
        req.user = s;
        req.clinic = q.clinicById.get(s.clinic_id);
        if (s.expires_at - Date.now() < (SESSION_DAYS - 1) * 864e5) q.touchSession.run(Date.now() + SESSION_DAYS * 864e5, sid);
      }
    }
    next();
  }
  app.use(loadUser);

  const auth = (req, res, next) => req.user && req.clinic ? next() : res.status(401).json({ error: 'Please log in' });
  const doctorOnly = (req, res, next) => req.user.role === 'doctor' ? next() : res.status(403).json({ error: 'Only the doctor account can do this' });
  // CSRF: every state-changing API call must carry a custom header, which a cross-site form cannot send.
  app.use('/api', (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    if (req.get('X-Nabz') !== '1') return res.status(403).json({ error: 'Request blocked' });
    next();
  });
  function sameOrigin(req) {
    const o = req.get('Origin');
    if (!o) return true;
    try { return new URL(o).host === req.get('Host'); } catch { return false; }
  }

  // ---------- helpers ----------
  const today = c => U.dayIn(c.tz);
  const parse = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
  const clinicOut = c => ({ id: c.id, slug: c.slug, name: c.name, doctor_name: c.doctor_name, qualification: c.qualification, reg_no: c.reg_no, address: c.address, phone: c.phone, timings: c.timings, fee: c.fee, avg_consult: c.avg_consult, booking_open: !!c.booking_open, tz: c.tz, meds: parse(c.meds, []) });
  const visitOut = (v, p) => ({ ...v, vitals: parse(v.vitals, {}), meds: parse(v.meds, []), patient: p || undefined });

  function avgConsult(c, day) {
    const rows = db.prepare("SELECT (done_at - called_at) / 60000.0 m FROM visits WHERE clinic_id = ? AND day = ? AND status = 'done' AND called_at IS NOT NULL AND done_at IS NOT NULL ORDER BY done_at DESC LIMIT 15").all(c.id, day).map(r => r.m).filter(m => m > 0.5 && m < 60).sort((a, b) => a - b);
    if (rows.length < 3) return c.avg_consult;
    const med = rows[Math.floor(rows.length / 2)];
    return Math.min(30, Math.max(2, Math.round(med)));
  }
  function queueState(c) {
    const day = today(c);
    const avg = avgConsult(c, day);
    const serving = q.serving.get(c.id, day);
    const waiting = q.waiting.all(c.id, day);
    const left = serving ? Math.max(1, avg - Math.floor((Date.now() - serving.called_at) / 60000)) : 0;
    const pat = db.prepare('SELECT id, name, phone, age, sex, chronic, allergies FROM patients WHERE id = ?');
    return {
      day, avg,
      serving: serving ? visitOut(serving, pat.get(serving.patient_id)) : null,
      waiting: waiting.map((v, i) => ({ ...visitOut(v, pat.get(v.patient_id)), wait_min: left + i * avg })),
      newWait: left + waiting.length * avg,
    };
  }
  function stats(c) {
    const day = today(c);
    const s = db.prepare("SELECT COUNT(*) seen, COALESCE(SUM(fee),0) collected, COALESCE(SUM(CASE WHEN pay_mode='UPI' THEN fee END),0) upi, COALESCE(SUM(CASE WHEN pay_mode='Cash' THEN fee END),0) cash FROM visits WHERE clinic_id = ? AND day = ? AND status = 'done'").get(c.id, day);
    const month = day.slice(0, 7) + '-01';
    const r = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(f.returned_fee),0) fee FROM followups f JOIN visits v ON v.id = f.returned_visit_id WHERE f.clinic_id = ? AND f.status = 'returned' AND v.day >= ?").get(c.id, month);
    const due = db.prepare("SELECT COUNT(*) n FROM followups WHERE clinic_id = ? AND status = 'open' AND due_date <= ?").get(c.id, day).n;
    return { ...s, recovered_n: r.n, recovered_fee: r.fee, followups_due: due };
  }
  function findOrCreatePatient(c, { patient_id, name, phone, age, sex }) {
    if (patient_id) {
      const p = q.patient.get(U.int(patient_id, { min: 1, name: 'patient' }), c.id);
      if (!p) throw new U.BadRequest('Patient not found');
      if (age != null || sex) db.prepare('UPDATE patients SET age = COALESCE(?, age), sex = CASE WHEN ? = \'\' THEN sex ELSE ? END WHERE id = ?').run(age, sex || '', sex || '', p.id);
      return p.id;
    }
    if (phone) {
      const p = db.prepare('SELECT id FROM patients WHERE clinic_id = ? AND phone = ? AND lower(name) = lower(?)').get(c.id, phone, name);
      if (p) {
        db.prepare('UPDATE patients SET age = COALESCE(?, age), sex = CASE WHEN ? = \'\' THEN sex ELSE ? END WHERE id = ?').run(age, sex || '', sex || '', p.id);
        return p.id;
      }
    }
    return db.prepare('INSERT INTO patients (clinic_id, name, phone, age, sex) VALUES (?, ?, ?, ?, ?)').run(c.id, name, phone, age, sex || '').lastInsertRowid;
  }
  const addVisit = db.transaction((c, patientId, complaint, source) => {
    const day = today(c);
    const m = q.maxToken.get(c.id, day);
    const code = U.randomId(9);
    const id = db.prepare('INSERT INTO visits (clinic_id, patient_id, day, token, pos, source, code, complaint, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(c.id, patientId, day, m.t + 1, m.p + 1, source, code, complaint, Date.now()).lastInsertRowid;
    return db.prepare('SELECT * FROM visits WHERE id = ?').get(id);
  });
  function sexOf(v) { const s = U.str(v, { max: 10 }); if (!['', 'M', 'F', 'Other'].includes(s)) throw new U.BadRequest('Sex must be M, F or Other'); return s; }

  // ---------- auth ----------
  app.post('/api/signup', (req, res) => {
    if (!loginLimit('signup:' + req.ip)) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
    const b = req.body || {};
    const clinicName = U.str(b.clinic_name, { max: 100, required: true, name: 'Clinic name' });
    const doctor = U.str(b.doctor_name, { max: 100, required: true, name: 'Doctor name' });
    const email = U.email(b.email);
    const pw = U.password(b.password);
    const phone = U.phone(b.phone);
    if (q.userByEmail.get(email) || db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return res.status(409).json({ error: 'An account with this email already exists. Log in instead.' });
    let slug = U.slugify(clinicName), n = 1;
    while (q.slugTaken.get(slug)) slug = `${U.slugify(clinicName).slice(0, 34)}-${++n}`;
    const userId = db.transaction(() => {
      const cid = db.prepare('INSERT INTO clinics (slug, name, doctor_name, qualification, reg_no, phone, address) VALUES (?,?,?,?,?,?,?)')
        .run(slug, clinicName, doctor, U.str(b.qualification, { max: 100 }), U.str(b.reg_no, { max: 60 }), phone, U.str(b.address, { max: 300 })).lastInsertRowid;
      return db.prepare("INSERT INTO users (clinic_id, email, name, role, pass_hash) VALUES (?,?,?,'doctor',?)").run(cid, email, doctor, U.hashPassword(pw)).lastInsertRowid;
    })();
    setSession(res, userId);
    res.status(201).json({ ok: true });
  });

  app.post('/api/login', (req, res) => {
    const b = req.body || {};
    if (!loginLimit('login:' + req.ip)) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
    const u = q.userByEmail.get(String(b.email || '').trim().toLowerCase());
    if (!u || !U.checkPassword(String(b.password || ''), u.pass_hash)) return res.status(401).json({ error: 'Email or password is wrong' });
    setSession(res, u.id);
    res.json({ ok: true });
  });

  app.post('/api/logout', (req, res) => {
    if (req.user) q.delSession.run(req.user.sid);
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  app.get('/api/me', auth, (req, res) => {
    res.json({ user: { id: req.user.uid, name: req.user.uname, email: req.user.email, role: req.user.role }, clinic: clinicOut(req.clinic), today: today(req.clinic) });
  });

  // ---------- clinic settings & staff ----------
  app.put('/api/clinic', auth, doctorOnly, (req, res) => {
    const b = req.body || {}, c = req.clinic;
    const tz = U.str(b.tz ?? c.tz, { max: 60 });
    if (!U.validTz(tz)) throw new U.BadRequest('Unknown time zone');
    let meds = b.meds ?? parse(c.meds, []);
    if (!Array.isArray(meds) || meds.length > 80) throw new U.BadRequest('Medicine list is invalid');
    meds = meds.map(m => ({ n: U.str(m.n, { max: 120, required: true, name: 'Medicine name' }), d: U.str(m.d, { max: 40 }), y: U.int(m.y ?? 5, { min: 1, max: 365, name: 'Days' }), note: U.str(m.note, { max: 120 }) }));
    db.prepare(`UPDATE clinics SET name=?, doctor_name=?, qualification=?, reg_no=?, address=?, phone=?, timings=?, fee=?, avg_consult=?, booking_open=?, tz=?, meds=? WHERE id=?`).run(
      U.str(b.name ?? c.name, { max: 100, required: true, name: 'Clinic name' }),
      U.str(b.doctor_name ?? c.doctor_name, { max: 100, required: true, name: 'Doctor name' }),
      U.str(b.qualification ?? c.qualification, { max: 100 }),
      U.str(b.reg_no ?? c.reg_no, { max: 60 }),
      U.str(b.address ?? c.address, { max: 300 }),
      b.phone === undefined ? c.phone : U.phone(b.phone),
      U.str(b.timings ?? c.timings, { max: 200 }),
      U.int(b.fee ?? c.fee, { max: 100000, name: 'Fee' }),
      U.int(b.avg_consult ?? c.avg_consult, { min: 1, max: 60, name: 'Average consult minutes' }),
      (b.booking_open ?? !!c.booking_open) ? 1 : 0,
      tz, JSON.stringify(meds), c.id);
    res.json({ clinic: clinicOut(q.clinicById.get(c.id)) });
  });

  app.get('/api/staff', auth, doctorOnly, (req, res) => {
    res.json({ staff: db.prepare('SELECT id, name, email, role, active FROM users WHERE clinic_id = ? ORDER BY id').all(req.clinic.id) });
  });
  app.post('/api/staff', auth, doctorOnly, (req, res) => {
    const b = req.body || {};
    const email = U.email(b.email);
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return res.status(409).json({ error: 'That email is already used' });
    db.prepare("INSERT INTO users (clinic_id, email, name, role, pass_hash) VALUES (?,?,?,'staff',?)").run(req.clinic.id, email, U.str(b.name, { max: 100, required: true, name: 'Name' }), U.hashPassword(U.password(b.password)));
    res.status(201).json({ ok: true });
  });
  app.delete('/api/staff/:id', auth, doctorOnly, (req, res) => {
    const id = U.int(req.params.id, { min: 1 });
    const r = db.prepare("UPDATE users SET active = 0 WHERE id = ? AND clinic_id = ? AND role = 'staff'").run(id, req.clinic.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    res.json({ ok: r.changes === 1 });
  });
  app.post('/api/password', auth, (req, res) => {
    const b = req.body || {};
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.uid);
    if (!U.checkPassword(String(b.current || ''), u.pass_hash)) return res.status(400).json({ error: 'Current password is wrong' });
    db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(U.hashPassword(U.password(b.next)), u.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(u.id, req.user.sid);
    res.json({ ok: true });
  });
  app.post('/api/clinic/delete', auth, doctorOnly, (req, res) => {
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.uid);
    if (!U.checkPassword(String((req.body || {}).password || ''), u.pass_hash)) return res.status(400).json({ error: 'Password is wrong' });
    db.prepare('DELETE FROM clinics WHERE id = ?').run(req.clinic.id);
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  // ---------- queue ----------
  app.get('/api/queue', auth, (req, res) => res.json({ ...queueState(req.clinic), stats: stats(req.clinic) }));

  app.post('/api/visits', auth, (req, res) => {
    const b = req.body || {}, c = req.clinic;
    const name = U.str(b.name, { max: 100, required: !b.patient_id, name: 'Name' });
    const phone = U.phone(b.phone);
    const age = U.int(b.age, { max: 120, optional: true, name: 'Age' });
    const pid = findOrCreatePatient(c, { patient_id: b.patient_id, name, phone, age, sex: sexOf(b.sex) });
    const v = addVisit(c, pid, U.str(b.complaint, { max: 300 }), 'desk');
    res.status(201).json({ visit: visitOut(v, q.patient.get(pid, c.id)), queue: queueState(c) });
  });

  app.post('/api/queue/next', auth, (req, res) => {
    const c = req.clinic, day = today(c);
    const out = db.transaction(() => {
      const cur = q.serving.get(c.id, day);
      if (cur) {
        if (!(req.body || {}).skip_current) return { error: `Token ${cur.token} is still in the room. Finish or skip it first.` };
        moveBack(c, day, cur);
      }
      const next = q.waiting.all(c.id, day)[0];
      if (!next) return { none: true };
      db.prepare("UPDATE visits SET status = 'serving', called_at = ? WHERE id = ?").run(Date.now(), next.id);
      return { called: next.id };
    })();
    if (out.error) return res.status(409).json({ error: out.error });
    res.json({ ...out, queue: queueState(c), stats: stats(c) });
  });

  // Patient not present: put them back two places down the line.
  function moveBack(c, day, v) {
    const w = q.waiting.all(c.id, day).filter(x => x.id !== v.id);
    const pos = w.length >= 2 ? (w[1].pos + (w[2] ? w[2].pos : w[1].pos + 1)) / 2 : (w.length ? w[w.length - 1].pos + 1 : v.pos);
    db.prepare("UPDATE visits SET status = 'waiting', called_at = NULL, pos = ? WHERE id = ?").run(pos, v.id);
  }

  app.post('/api/visits/:id/:action', auth, (req, res) => {
    const c = req.clinic, day = today(c);
    const v = q.visit.get(U.int(req.params.id, { min: 1 }), c.id);
    if (!v) return res.status(404).json({ error: 'Visit not found' });
    const action = req.params.action;
    if (action === 'up') {
      if (v.status !== 'waiting') throw new U.BadRequest('Only waiting patients can be moved');
      const w = q.waiting.all(c.id, day);
      const i = w.findIndex(x => x.id === v.id);
      if (i > 0) db.transaction(() => {
        db.prepare('UPDATE visits SET pos = ? WHERE id = ?').run(w[i - 1].pos, v.id);
        db.prepare('UPDATE visits SET pos = ? WHERE id = ?').run(w[i].pos, w[i - 1].id);
      })();
    } else if (action === 'skip') {
      if (v.status !== 'serving') throw new U.BadRequest('Only the patient in the room can be skipped');
      moveBack(c, day, v);
    } else if (action === 'cancel') {
      if (!['waiting', 'serving'].includes(v.status)) throw new U.BadRequest('This visit is already closed');
      db.prepare("UPDATE visits SET status = 'cancelled' WHERE id = ?").run(v.id);
    } else if (action === 'call') {
      if (v.status !== 'waiting') throw new U.BadRequest('Patient is not waiting');
      if (q.serving.get(c.id, day)) return res.status(409).json({ error: 'Someone is already in the room' });
      db.prepare("UPDATE visits SET status = 'serving', called_at = ? WHERE id = ?").run(Date.now(), v.id);
    } else if (action === 'draft' || action === 'finish') {
      saveConsult(c, v, req.body || {}, action === 'finish');
      if (action === 'finish' && (req.body || {}).call_next && !q.serving.get(c.id, day)) {
        const next = q.waiting.all(c.id, day)[0];
        if (next) db.prepare("UPDATE visits SET status = 'serving', called_at = ? WHERE id = ?").run(Date.now(), next.id);
      }
    } else return res.status(404).json({ error: 'Unknown action' });
    res.json({ visit: visitOut(q.visit.get(v.id, c.id), q.patient.get(v.patient_id, c.id)), queue: queueState(c), stats: stats(c) });
  });

  const MODES = ['UPI', 'Cash', 'Card', 'Free'];
  function saveConsult(c, v, b, finish) {
    if (finish && !['serving', 'done'].includes(v.status)) throw new U.BadRequest('Call this patient before finishing the consult');
    if (v.status === 'cancelled') throw new U.BadRequest('This visit was cancelled');
    const vit = b.vitals || {};
    const vitals = {};
    for (const k of ['bp', 'pulse', 'sugar', 'temp', 'spo2', 'wt']) { const s = U.str(vit[k], { max: 20, name: k }); if (s) vitals[k] = s; }
    const meds = Array.isArray(b.meds) ? b.meds : [];
    if (meds.length > 30) throw new U.BadRequest('Too many medicines');
    const medsClean = meds.map(m => ({ n: U.str(m.n, { max: 120, name: 'Medicine' }), d: U.str(m.d, { max: 40, name: 'Dose' }), y: U.int(m.y, { min: 0, max: 365, optional: true, name: 'Days' }), note: U.str(m.note, { max: 120, name: 'Note' }) })).filter(m => m.n);
    const diagnosis = U.str(b.diagnosis, { max: 300, name: 'Diagnosis' });
    const advice = U.str(b.advice, { max: 1000, name: 'Advice' });
    const fuDays = U.int(b.followup_days, { min: 0, max: 365, optional: true, name: 'Follow-up days' }) || 0;
    const followup = fuDays ? U.addDays(v.day, fuDays) : null;
    const chronic = U.str(b.chronic, { max: 80, name: 'Condition' });
    const allergies = U.str(b.allergies, { max: 200, name: 'Allergies' });
    const mode = U.str(b.pay_mode || 'UPI', { max: 10 });
    if (!MODES.includes(mode)) throw new U.BadRequest('Payment mode is invalid');
    const fee = mode === 'Free' ? 0 : U.int(b.fee ?? c.fee, { max: 100000, name: 'Fee' });
    if (finish && !diagnosis && !medsClean.length && !advice) throw new U.BadRequest('Add a diagnosis, medicine or advice first');

    db.transaction(() => {
      db.prepare('UPDATE visits SET vitals=?, diagnosis=?, advice=?, meds=?, followup_date=?, fee=?, pay_mode=? WHERE id=?')
        .run(JSON.stringify(vitals), diagnosis, advice, JSON.stringify(medsClean), followup, finish || v.status === 'done' ? fee : null, finish || v.status === 'done' ? mode : null, v.id);
      if (b.chronic !== undefined || b.allergies !== undefined) db.prepare('UPDATE patients SET chronic = ?, allergies = ? WHERE id = ?').run(chronic, allergies, v.patient_id);
      if (!finish) return;
      const first = v.status !== 'done';
      if (first) {
        db.prepare("UPDATE visits SET status = 'done', done_at = ? WHERE id = ?").run(Date.now(), v.id);
        // This visit closes earlier follow-ups that were waiting for the patient to return.
        db.prepare("UPDATE followups SET status = 'returned', returned_visit_id = ?, returned_fee = ? WHERE patient_id = ? AND clinic_id = ? AND status = 'open' AND visit_id != ? AND due_date <= ?")
          .run(v.id, fee, v.patient_id, c.id, v.id, U.addDays(v.day, 7));
      } else {
        db.prepare("UPDATE followups SET returned_fee = ? WHERE returned_visit_id = ?").run(fee, v.id);
      }
      db.prepare("DELETE FROM followups WHERE visit_id = ? AND status = 'open'").run(v.id);
      if (followup) db.prepare('INSERT INTO followups (clinic_id, patient_id, visit_id, due_date, reason) VALUES (?,?,?,?,?)').run(c.id, v.patient_id, v.id, followup, chronic || diagnosis);
    })();
  }

  app.get('/api/visits/:id', auth, (req, res) => {
    const v = q.visit.get(U.int(req.params.id, { min: 1 }), req.clinic.id);
    if (!v) return res.status(404).json({ error: 'Visit not found' });
    const history = db.prepare("SELECT id, day, diagnosis, vitals, meds, fee FROM visits WHERE patient_id = ? AND status = 'done' AND id != ? ORDER BY day DESC, id DESC LIMIT 10").all(v.patient_id, v.id).map(h => visitOut(h));
    res.json({ visit: visitOut(v, q.patient.get(v.patient_id, req.clinic.id)), history });
  });

  // ---------- patients ----------
  app.get('/api/patients', auth, (req, res) => {
    const term = U.str(req.query.q, { max: 100 });
    const like = '%' + term.replace(/[%_\\]/g, m => '\\' + m) + '%';
    const digits = term.replace(/\D/g, '');
    const rows = db.prepare(`SELECT p.*, (SELECT MAX(day) FROM visits v WHERE v.patient_id = p.id AND v.status = 'done') last_visit,
        (SELECT COUNT(*) FROM visits v WHERE v.patient_id = p.id AND v.status = 'done') visits
      FROM patients p WHERE p.clinic_id = ? AND (? = '' OR p.name LIKE ? ESCAPE '\\' OR (? != '' AND p.phone LIKE ?))
      ORDER BY COALESCE(last_visit, p.created_at) DESC LIMIT 50`).all(req.clinic.id, term, like, digits, '%' + digits + '%');
    res.json({ patients: rows });
  });
  app.get('/api/patients/:id', auth, (req, res) => {
    const p = q.patient.get(U.int(req.params.id, { min: 1 }), req.clinic.id);
    if (!p) return res.status(404).json({ error: 'Patient not found' });
    const visits = db.prepare("SELECT * FROM visits WHERE patient_id = ? AND status = 'done' ORDER BY day DESC, id DESC LIMIT 100").all(p.id).map(v => visitOut(v));
    res.json({ patient: p, visits });
  });
  app.put('/api/patients/:id', auth, (req, res) => {
    const p = q.patient.get(U.int(req.params.id, { min: 1 }), req.clinic.id);
    if (!p) return res.status(404).json({ error: 'Patient not found' });
    const b = req.body || {};
    db.prepare('UPDATE patients SET name=?, phone=?, age=?, sex=?, chronic=?, allergies=? WHERE id=?').run(
      U.str(b.name ?? p.name, { max: 100, required: true, name: 'Name' }), b.phone === undefined ? p.phone : U.phone(b.phone),
      b.age === undefined ? p.age : U.int(b.age, { max: 120, optional: true, name: 'Age' }), b.sex === undefined ? p.sex : sexOf(b.sex),
      U.str(b.chronic ?? p.chronic, { max: 80 }), U.str(b.allergies ?? p.allergies, { max: 200 }), p.id);
    res.json({ patient: q.patient.get(p.id, req.clinic.id) });
  });

  // ---------- follow-ups ----------
  app.get('/api/followups', auth, (req, res) => {
    const c = req.clinic, day = today(c);
    const filter = ['due', 'upcoming', 'returned', 'all'].includes(req.query.filter) ? req.query.filter : 'due';
    const where = { due: "f.status = 'open' AND f.due_date <= @week", upcoming: "f.status = 'open' AND f.due_date > @week", returned: "f.status = 'returned'", all: '1=1' }[filter];
    const rows = db.prepare(`SELECT f.*, p.name, p.phone, p.chronic, v.day last_visit, v.diagnosis FROM followups f
      JOIN patients p ON p.id = f.patient_id JOIN visits v ON v.id = f.visit_id
      WHERE f.clinic_id = @cid AND ${where} ORDER BY f.due_date ${filter === 'returned' ? 'DESC' : 'ASC'} LIMIT 300`).all(where.includes('@week') ? { cid: c.id, week: U.addDays(day, 3) } : { cid: c.id });
    res.json({ today: day, followups: rows.map(r => ({ ...r, days: U.daysBetween(day, r.due_date) })) });
  });
  app.post('/api/followups/:id/:action', auth, (req, res) => {
    const f = db.prepare('SELECT * FROM followups WHERE id = ? AND clinic_id = ?').get(U.int(req.params.id, { min: 1 }), req.clinic.id);
    if (!f) return res.status(404).json({ error: 'Follow-up not found' });
    const a = req.params.action;
    if (a === 'reminded') db.prepare('UPDATE followups SET reminded_at = ? WHERE id = ?').run(Date.now(), f.id);
    else if (a === 'dismiss') db.prepare("UPDATE followups SET status = 'dismissed' WHERE id = ?").run(f.id);
    else if (a === 'reopen') db.prepare("UPDATE followups SET status = 'open', returned_visit_id = NULL, returned_fee = NULL WHERE id = ?").run(f.id);
    else return res.status(404).json({ error: 'Unknown action' });
    res.json({ ok: true });
  });

  // ---------- reports & export ----------
  app.get('/api/reports', auth, (req, res) => {
    const c = req.clinic, day = today(c);
    const days = U.int(req.query.days ?? 30, { min: 1, max: 366, name: 'days' });
    const from = U.addDays(day, -(days - 1));
    const rows = db.prepare(`SELECT day, COUNT(*) patients, COALESCE(SUM(fee),0) collected, SUM(source='online') online,
        COALESCE(SUM(CASE WHEN pay_mode='UPI' THEN fee END),0) upi, COALESCE(SUM(CASE WHEN pay_mode='Cash' THEN fee END),0) cash
      FROM visits WHERE clinic_id = ? AND status = 'done' AND day >= ? GROUP BY day ORDER BY day`).all(c.id, from);
    const fu = db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(f.returned_fee),0) fee FROM followups f JOIN visits v ON v.id = f.returned_visit_id WHERE f.clinic_id = ? AND f.status='returned' AND v.day >= ?`).get(c.id, from);
    const newP = db.prepare("SELECT COUNT(*) n FROM patients WHERE clinic_id = ? AND id IN (SELECT patient_id FROM visits WHERE clinic_id = ? AND status='done' GROUP BY patient_id HAVING MIN(day) >= ?)").get(c.id, c.id, from).n;
    const waits = db.prepare("SELECT (called_at - created_at)/60000.0 w FROM visits WHERE clinic_id = ? AND day >= ? AND called_at IS NOT NULL AND status='done'").all(c.id, from).map(r => r.w).sort((a, b) => a - b);
    res.json({ from, to: day, days: rows, followups_returned: fu.n, followups_fee: fu.fee, new_patients: newP, median_wait: waits.length ? Math.round(waits[Math.floor(waits.length / 2)]) : null });
  });

  const csv = rows => rows.map(r => r.map(x => { const s = String(x ?? ''); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""')}"` : s; }).join(',')).join('\r\n');
  app.get('/api/export/:what', auth, doctorOnly, (req, res) => {
    const c = req.clinic;
    let out;
    if (req.params.what === 'patients.csv') {
      out = [['id', 'name', 'phone', 'age', 'sex', 'chronic', 'allergies', 'created_at'], ...db.prepare('SELECT * FROM patients WHERE clinic_id = ? ORDER BY id').all(c.id).map(p => [p.id, p.name, p.phone, p.age, p.sex, p.chronic, p.allergies, p.created_at])];
    } else if (req.params.what === 'visits.csv') {
      out = [['visit_id', 'date', 'token', 'patient_id', 'patient', 'phone', 'complaint', 'diagnosis', 'vitals', 'medicines', 'advice', 'followup', 'fee', 'pay_mode', 'source'],
        ...db.prepare("SELECT v.*, p.name, p.phone FROM visits v JOIN patients p ON p.id = v.patient_id WHERE v.clinic_id = ? AND v.status = 'done' ORDER BY v.day, v.token").all(c.id)
          .map(v => [v.id, v.day, v.token, v.patient_id, v.name, v.phone, v.complaint, v.diagnosis, Object.entries(parse(v.vitals, {})).map(e => e.join(' ')).join('; '), parse(v.meds, []).map(m => `${m.n} ${m.d} x${m.y ?? ''}d`).join('; '), v.advice, v.followup_date, v.fee, v.pay_mode, v.source])];
    } else return res.status(404).json({ error: 'Unknown export' });
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${c.slug}-${req.params.what}"` });
    res.send('﻿' + csv(out));
  });

  // ---------- printable prescription ----------
  app.get('/rx/:id', (req, res) => {
    if (!req.user) return res.redirect('/app#login');
    const v = q.visit.get(Number(req.params.id) || 0, req.clinic.id);
    if (!v) return res.status(404).send(pages.simple('Not found', 'This prescription was not found.'));
    res.send(pages.rx(req.clinic, visitOut(v), q.patient.get(v.patient_id, req.clinic.id)));
  });

  // ---------- public patient pages ----------
  app.get('/c/:slug', (req, res) => {
    const c = q.clinicBySlug.get(req.params.slug);
    if (!c) return res.status(404).send(pages.simple('Clinic not found', 'Check the link with your clinic.'));
    res.send(pages.clinic(c, queueState(c), req.query.err));
  });
  app.post('/c/:slug/book', (req, res) => {
    const c = q.clinicBySlug.get(req.params.slug);
    if (!c) return res.status(404).send(pages.simple('Clinic not found', 'Check the link with your clinic.'));
    if (!sameOrigin(req)) return res.status(403).send(pages.simple('Blocked', 'Please book from the clinic page.'));
    const back = err => res.redirect(303, `/c/${c.slug}?err=${encodeURIComponent(err)}`);
    if (!c.booking_open) return back('Online tokens are closed right now. Please visit the clinic.');
    if (!bookLimit('book:' + req.ip)) return back('Too many bookings from this device. Please call the clinic.');
    let name, phone, age;
    try {
      name = U.str(req.body.name, { max: 100, required: true, name: 'Name' });
      phone = U.phone(req.body.phone);
      age = U.int(req.body.age, { max: 120, optional: true, name: 'Age' });
      if (!phone) throw new U.BadRequest('Mobile number is required');
    } catch (e) { return back(e.message); }
    const day = today(c);
    const existing = db.prepare("SELECT v.code FROM visits v JOIN patients p ON p.id = v.patient_id WHERE v.clinic_id = ? AND v.day = ? AND p.phone = ? AND lower(p.name) = lower(?) AND v.status IN ('waiting','serving')").get(c.id, day, phone, name);
    if (existing) return res.redirect(303, `/t/${existing.code}`);
    const active = db.prepare("SELECT COUNT(*) n FROM visits v JOIN patients p ON p.id = v.patient_id WHERE v.clinic_id = ? AND v.day = ? AND p.phone = ? AND v.status IN ('waiting','serving')").get(c.id, day, phone).n;
    if (active >= 4) return back('This number already has 4 tokens today. Please call the clinic.');
    const pid = findOrCreatePatient(c, { name, phone, age, sex: '' });
    const v = addVisit(c, pid, U.str(req.body.complaint, { max: 300 }) || 'Booked online', 'online');
    res.redirect(303, `/t/${v.code}`);
  });
  app.get('/t/:code', (req, res) => {
    const v = q.visitByCode.get(String(req.params.code));
    if (!v) return res.status(404).send(pages.simple('Token not found', 'This token link is not valid.'));
    const c = q.clinicById.get(v.clinic_id);
    res.send(pages.token(c, v, queueState(c)));
  });
  app.post('/t/:code/cancel', (req, res) => {
    if (!sameOrigin(req)) return res.status(403).send(pages.simple('Blocked', 'Please cancel from your token page.'));
    const v = q.visitByCode.get(String(req.params.code));
    if (v && v.status === 'waiting') db.prepare("UPDATE visits SET status = 'cancelled' WHERE id = ?").run(v.id);
    res.redirect(303, `/t/${req.params.code}`);
  });

  // ---------- static app ----------
  app.use(express.static(path.join(__dirname, '..', 'public'), { index: false, maxAge: '1h' }));
  app.get('/app', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'app.html')));
  app.get('/', (req, res) => res.send(pages.landing()));
  app.get('/healthz', (req, res) => { db.prepare('SELECT 1').get(); res.json({ ok: true }); });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  app.use((req, res) => res.status(404).send(pages.simple('Page not found', 'Check the address.')));
  app.use((err, req, res, _next) => {
    const status = err.status || err.statusCode || 500;
    if (status >= 500) console.error(err);
    const msg = status >= 500 ? 'Something went wrong. Please try again.' : err.expose === false ? 'Bad request' : err.message;
    if (req.path.startsWith('/api')) return res.status(status).json({ error: msg });
    res.status(status).send(pages.simple('Error', msg));
  });
  return app;
}

module.exports = { createApp };
