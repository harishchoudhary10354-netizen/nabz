'use strict';
// Creates a demo clinic with 30 days of sample history.
// Login: demo@nabz.example / demo12345   (run: npm run seed)
const path = require('node:path');
const { open } = require('../src/db');
const U = require('../src/util');

const db = open(process.env.DB_FILE || path.join(__dirname, '..', 'data', 'nabz.db'));
const EMAIL = 'demo@nabz.example';
const old = db.prepare('SELECT clinic_id FROM users WHERE email = ?').get(EMAIL);
if (old) db.prepare('DELETE FROM clinics WHERE id = ?').run(old.clinic_id);

let s = 42; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
const pick = a => a[Math.floor(rnd() * a.length)];
const tz = 'Asia/Kolkata', today = U.dayIn(tz);

const cid = db.prepare(`INSERT INTO clinics (slug, name, doctor_name, qualification, reg_no, address, phone) VALUES (?,?,?,?,?,?,?)`)
  .run('demo-clinic', 'Demo Family Clinic', 'Dr. Demo Doctor', 'MBBS', 'DEMO-0000', '12 Sample Road, Sample Nagar', '919800000000').lastInsertRowid;
db.prepare("INSERT INTO users (clinic_id, email, name, role, pass_hash) VALUES (?,?,?,'doctor',?)").run(cid, EMAIL, 'Dr. Demo Doctor', U.hashPassword('demo12345'));

const first = ['Ramesh', 'Sunita', 'Arif', 'Kavita', 'Harbhajan', 'Lata', 'Prakash', 'Pooja', 'Ravi', 'Meena', 'Aman', 'Neha', 'Suresh', 'Anil', 'Geeta', 'Imran', 'Rekha', 'Vikas', 'Farah', 'Tarun', 'Deepak', 'Shalini', 'Om', 'Seema', 'Rahul'];
const last = ['Gupta', 'Devi', 'Khan', 'Rao', 'Singh', 'Mehra', 'Jha', 'Verma', 'Yadav', 'Kapoor', 'Joshi', 'Pal', 'Kumar', 'Sharma'];
const acute = [['Fever, body ache', 'Viral fever', [['Paracetamol 650 mg tab', '1-0-1', 3, 'After food, if fever']]], ['Cough, sore throat', 'Upper respiratory infection', [['Cetirizine 10 mg tab', '0-0-1', 5, 'At night'], ['Paracetamol 650 mg tab', 'SOS', 3, 'If fever']]], ['Acidity, burning', 'Gastritis', [['Pantoprazole 40 mg tab', '1-0-0', 7, 'Before breakfast']]], ['Loose motions', 'Acute gastroenteritis', [['ORS sachet', 'As directed', 3, '1 sachet in 1 L water']]]];
const chronic = [['Diabetes', 'Type 2 diabetes, follow-up', [['Metformin 500 mg tab', '1-0-1', 30, 'After food']]], ['Hypertension', 'Hypertension, follow-up', [['Amlodipine 5 mg tab', '1-0-0', 30, '']]]];

const patients = [];
for (let i = 0; i < 60; i++) {
  const ch = i < 18 ? pick(chronic) : null;
  const ph = '9198' + String(10000000 + Math.floor(rnd() * 89999999)).slice(0, 8);
  const id = db.prepare('INSERT INTO patients (clinic_id, name, phone, age, sex, chronic) VALUES (?,?,?,?,?,?)').run(cid, `${pick(first)} ${pick(last)}`, ph, 18 + Math.floor(rnd() * 60), rnd() < .5 ? 'M' : 'F', ch ? ch[0] : '').lastInsertRowid;
  patients.push({ id, ch });
}
const ins = db.prepare(`INSERT INTO visits (clinic_id, patient_id, day, token, pos, status, source, code, complaint, vitals, diagnosis, advice, meds, followup_date, fee, pay_mode, created_at, called_at, done_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
const insFu = db.prepare('INSERT INTO followups (clinic_id, patient_id, visit_id, due_date, reason, status, returned_visit_id, returned_fee) VALUES (?,?,?,?,?,?,?,?)');
const lastFu = new Map();
db.transaction(() => {
  for (let back = 30; back >= 1; back--) {
    const day = U.addDays(today, -back);
    if (new Date(day + 'T00:00:00Z').getUTCDay() === 0) continue; // closed Sunday
    const n = 14 + Math.floor(rnd() * 14);
    const base = Date.now() - back * 864e5 - 6 * 3600e3;
    for (let t = 1; t <= n; t++) {
      const p = pick(patients);
      const [cmp, dx, meds] = p.ch && rnd() < .7 ? ['Routine check, refill', p.ch[1], p.ch[2]] : pick(acute);
      const fuDays = p.ch ? 30 : (rnd() < .2 ? 5 : 0);
      const fu = fuDays ? U.addDays(day, fuDays) : null;
      const vit = p.ch ? { bp: `${120 + Math.floor(rnd() * 30)}/${78 + Math.floor(rnd() * 14)}`, sugar: String(110 + Math.floor(rnd() * 90)) } : { temp: (98 + rnd() * 3).toFixed(1) };
      const created = base + t * 7 * 60e3, called = created + (5 + rnd() * 25) * 60e3, done = called + (3 + rnd() * 6) * 60e3;
      const fee = 300, mode = rnd() < .65 ? 'UPI' : 'Cash';
      const vid = ins.run(cid, p.id, day, t, t, 'done', rnd() < .25 ? 'online' : 'desk', U.randomId(9), cmp, JSON.stringify(vit), dx, p.ch ? 'Walk 30 min daily. Less salt and sugar.' : 'Plenty of fluids, rest.', JSON.stringify(meds.map(([n, d, y, note]) => ({ n, d, y, note }))), fu, fee, mode, created, called, done).lastInsertRowid;
      const prev = lastFu.get(p.id);
      if (prev) { db.prepare("UPDATE followups SET status='returned', returned_visit_id=?, returned_fee=? WHERE id=?").run(vid, fee, prev); lastFu.delete(p.id); }
      if (fu) lastFu.set(p.id, insFu.run(cid, p.id, vid, fu, p.ch ? p.ch[0] : dx, 'open', null, null).lastInsertRowid);
    }
  }
  // chronic patients who never came back: overdue follow-ups
  for (const p of patients.filter(x => x.ch && !lastFu.has(x.id)).slice(0, 6)) {
    const day = U.addDays(today, -(35 + Math.floor(rnd() * 10)));
    const vid = ins.run(cid, p.id, day, 99, 99, 'done', 'desk', U.randomId(9), 'Routine check, refill', '{}', p.ch[1], '', JSON.stringify(p.ch[2].map(([n, d, y, note]) => ({ n, d, y, note }))), U.addDays(day, 30), 300, 'Cash', Date.now() - 40 * 864e5, null, null).lastInsertRowid;
    insFu.run(cid, p.id, vid, U.addDays(day, 30), p.ch[0], 'open', null, null);
  }
  // today's queue
  const now = Date.now();
  for (let t = 1; t <= 8; t++) {
    const p = patients[20 + t];
    const status = t <= 3 ? 'done' : t === 4 ? 'serving' : 'waiting';
    const [cmp, dx, meds] = pick(acute);
    ins.run(cid, p.id, today, t, t, status, t % 3 === 0 ? 'online' : 'desk', U.randomId(9), cmp, status === 'done' ? JSON.stringify({ temp: '99.4' }) : '{}', status === 'done' ? dx : '', '', status === 'done' ? JSON.stringify(meds.map(([n, d, y, note]) => ({ n, d, y, note }))) : '[]', null, status === 'done' ? 300 : null, status === 'done' ? 'UPI' : null,
      now - (60 - t * 6) * 60e3, status === 'waiting' ? null : now - (50 - t * 8) * 60e3, status === 'done' ? now - (45 - t * 8) * 60e3 : null);
  }
})();
console.log(`Demo clinic ready. Log in with ${EMAIL} / demo12345. Patient page: /c/demo-clinic`);
db.close();
