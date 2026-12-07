'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../src/db');
const { createApp } = require('../src/app');
const U = require('../src/util');

let server, base;
test.before(async () => {
  const app = createApp(open(':memory:'));
  await new Promise(r => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

function client() {
  let cookie = '';
  const call = async (method, path, body, { headers = {}, form } = {}) => {
    const h = { ...headers };
    if (cookie) h.Cookie = cookie;
    let payload;
    if (form) { h['Content-Type'] = 'application/x-www-form-urlencoded'; payload = new URLSearchParams(form).toString(); }
    else if (body !== undefined) { h['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    if (path.startsWith('/api') && method !== 'GET' && h['X-Nabz'] === undefined) h['X-Nabz'] = '1';
    const r = await fetch(base + path, { method, headers: h, body: payload, redirect: 'manual' });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0].endsWith('=') ? '' : sc.split(';')[0];
    const text = await r.text();
    let json; try { json = JSON.parse(text); } catch { /* html */ }
    return { status: r.status, json, text, headers: r.headers };
  };
  return { call };
}
async function newClinic(name = 'Test Clinic', email = `doc${Math.random()}@x.in`) {
  const c = client();
  const r = await c.call('POST', '/api/signup', { clinic_name: name, doctor_name: 'Dr. Test', email, password: 'secret123', phone: '9876543210' });
  assert.equal(r.status, 201, r.text);
  return c;
}

test('util: phone normalisation and dates', () => {
  assert.equal(U.phone('98765 43210'), '919876543210');
  assert.equal(U.phone('+91 98765-43210'), '919876543210');
  assert.equal(U.phone('09876543210'), '919876543210');
  assert.equal(U.phone(''), '');
  assert.throws(() => U.phone('12345'));
  assert.equal(U.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(U.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(U.daysBetween('2026-12-07', '2027-01-06'), 30);
  assert.equal(U.dayIn('Asia/Kolkata', Date.UTC(2026, 11, 6, 19, 0)), '2026-12-07'); // 00:30 IST next day
  assert.ok(U.checkPassword('abc12345', U.hashPassword('abc12345')));
  assert.ok(!U.checkPassword('wrong', U.hashPassword('abc12345')));
});

test('signup, login, logout and auth checks', async () => {
  const email = 'login@x.in';
  const c = await newClinic('Login Clinic', email);
  assert.equal((await c.call('GET', '/api/me')).json.clinic.name, 'Login Clinic');
  assert.equal((await c.call('POST', '/api/signup', { clinic_name: 'Again', doctor_name: 'D', email, password: 'secret123' })).status, 409);
  await c.call('POST', '/api/logout');
  assert.equal((await c.call('GET', '/api/me')).status, 401);
  assert.equal((await c.call('POST', '/api/login', { email, password: 'nope' })).status, 401);
  assert.equal((await c.call('POST', '/api/login', { email: 'LOGIN@x.in', password: 'secret123' })).status, 200);
  assert.equal((await c.call('GET', '/api/me')).status, 200);
});

test('state-changing API calls need the CSRF header', async () => {
  const c = await newClinic();
  const r = await c.call('POST', '/api/visits', { name: 'A' }, { headers: { 'X-Nabz': '' } });
  assert.equal(r.status, 403);
});

test('queue: tokens, call next, move up, skip, finish with follow-up, auto return', async () => {
  const c = await newClinic();
  const a = (await c.call('POST', '/api/visits', { name: 'Asha', phone: '9811111111', age: 50, sex: 'F', complaint: 'BP check' })).json.visit;
  const b = (await c.call('POST', '/api/visits', { name: 'Bala', phone: '9822222222' })).json.visit;
  const d = (await c.call('POST', '/api/visits', { name: 'Dev' })).json.visit;
  assert.deepEqual([a.token, b.token, d.token], [1, 2, 3]);

  let r = await c.call('POST', `/api/visits/${d.id}/up`, {});
  assert.deepEqual(r.json.queue.waiting.map(w => w.token), [1, 3, 2]);

  r = await c.call('POST', '/api/queue/next', {});
  assert.equal(r.json.queue.serving.token, 1);
  assert.equal((await c.call('POST', '/api/queue/next', {})).status, 409, 'cannot call next while someone is in the room');

  r = await c.call('POST', `/api/visits/${a.id}/skip`, {});
  assert.deepEqual(r.json.queue.waiting.map(w => w.token), [3, 2, 1], 'skipped patient goes back two places');
  r = await c.call('POST', '/api/queue/next', {});
  assert.equal(r.json.queue.serving.token, 3);
  assert.equal((await c.call('POST', `/api/visits/${d.id}/finish`, {})).status, 400, 'empty consult is refused');
  r = await c.call('POST', `/api/visits/${d.id}/finish`, { diagnosis: 'Viral fever', meds: [{ n: 'Paracetamol 650', d: '1-0-1', y: 3 }], fee: 300, pay_mode: 'UPI', call_next: true });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.visit.status, 'done');
  assert.equal(r.json.queue.serving.token, 2);
  assert.equal(r.json.stats.collected, 300);

  // Bala: chronic, follow-up in 0 days so it is due today
  r = await c.call('POST', `/api/visits/${b.id}/draft`, { diagnosis: 'HTN', vitals: { bp: '150/95' } });
  assert.equal(r.json.visit.vitals.bp, '150/95');
  r = await c.call('POST', `/api/visits/${b.id}/finish`, { diagnosis: 'Hypertension', chronic: 'Hypertension', followup_days: 1, fee: 0, pay_mode: 'Free', meds: [{ n: 'Amlodipine 5', d: '1-0-0', y: 30 }] });
  assert.equal(r.json.visit.fee, 0);
  let fu = (await c.call('GET', '/api/followups?filter=due')).json.followups;
  assert.equal(fu.length, 1);
  assert.equal(fu[0].reason, 'Hypertension');
  assert.equal(fu[0].days, 1);
  assert.equal((await c.call('POST', `/api/followups/${fu[0].id}/reminded`)).status, 200);

  // Bala returns: new visit closes the follow-up
  const b2 = (await c.call('POST', '/api/visits', { patient_id: b.patient_id })).json.visit;
  assert.equal(b2.patient_id, b.patient_id);
  assert.equal((await c.call('POST', `/api/visits/${b2.id}/call`, {})).status, 200, 'call a specific patient out of order');
  assert.equal((await c.call('POST', `/api/visits/${b2.id}/finish`, { diagnosis: 'HTN review', fee: 300, pay_mode: 'Cash' })).status, 200);
  const st = (await c.call('GET', '/api/queue')).json;
  fu = (await c.call('GET', '/api/followups?filter=returned')).json.followups;
  assert.equal(fu.length, 1);
  assert.equal(fu[0].returned_fee, 300);
  assert.equal(st.stats.recovered_n, 1);

  const pats = (await c.call('GET', '/api/patients?q=98222')).json.patients;
  assert.equal(pats.length, 1);
  assert.equal(pats[0].visits, 2);
  assert.equal(pats[0].chronic, 'Hypertension');
});

test('finish refuses patients who were never called', async () => {
  const c = await newClinic();
  const v = (await c.call('POST', '/api/visits', { name: 'Zed' })).json.visit;
  const r = await c.call('POST', `/api/visits/${v.id}/finish`, { diagnosis: 'x' });
  assert.equal(r.status, 400);
});

test('clinics cannot see each other\'s data', async () => {
  const c1 = await newClinic('One');
  const c2 = await newClinic('Two');
  const v = (await c1.call('POST', '/api/visits', { name: 'Secret Patient', phone: '9833333333' })).json.visit;
  assert.equal((await c2.call('GET', `/api/visits/${v.id}`)).status, 404);
  assert.equal((await c2.call('POST', `/api/visits/${v.id}/cancel`, {})).status, 404);
  assert.equal((await c2.call('GET', `/api/patients/${v.patient_id}`)).status, 404);
  assert.equal((await c2.call('GET', '/api/patients?q=Secret')).json.patients.length, 0);
  assert.equal((await c2.call('GET', `/rx/${v.id}`)).status, 404);
  assert.equal((await c2.call('POST', '/api/visits', { patient_id: v.patient_id })).status, 400);
});

test('public booking page, token status, duplicate booking and cancel', async () => {
  const c = await newClinic('Public <Clinic>');
  const me = (await c.call('GET', '/api/me')).json;
  const anon = client();
  let r = await anon.call('GET', `/c/${me.clinic.slug}`);
  assert.equal(r.status, 200);
  assert.ok(r.text.includes('Public &lt;Clinic&gt;'), 'clinic name is escaped');
  assert.ok(!r.text.includes('<Clinic>'));

  r = await anon.call('POST', `/c/${me.clinic.slug}/book`, undefined, { form: { name: '<script>alert(1)</script>', phone: '98444 44444' } });
  assert.equal(r.status, 303);
  const loc = r.headers.get('location');
  assert.match(loc, /^\/t\//);
  r = await anon.call('GET', loc);
  assert.ok(r.text.includes('Your token'));
  r = await anon.call('POST', `/c/${me.clinic.slug}/book`, undefined, { form: { name: '<script>alert(1)</script>', phone: '9844444444' } });
  assert.equal(r.headers.get('location'), loc, 'same person gets the same token');

  const q = (await c.call('GET', '/api/queue')).json;
  assert.equal(q.waiting[0].source, 'online');
  assert.equal(q.waiting[0].patient.phone, '919844444444');

  r = await anon.call('POST', `/c/${me.clinic.slug}/book`, undefined, { form: { name: 'No Phone' } });
  assert.match(decodeURIComponent(r.headers.get('location')), /Mobile number is required/);
  r = await anon.call('POST', `/c/${me.clinic.slug}/book`, undefined, { form: { name: 'X', phone: '9844444445' }, headers: { Origin: 'https://evil.example' } });
  assert.equal(r.status, 403);

  r = await anon.call('POST', loc + '/cancel', undefined, { form: {} });
  assert.equal(r.status, 303);
  assert.equal((await c.call('GET', '/api/queue')).json.waiting.length, 0);

  await c.call('PUT', '/api/clinic', { booking_open: false });
  r = await anon.call('POST', `/c/${me.clinic.slug}/book`, undefined, { form: { name: 'Late', phone: '9855555555' } });
  assert.match(decodeURIComponent(r.headers.get('location')), /closed/);
});

test('prescription page and CSV export', async () => {
  const c = await newClinic('Rx Clinic');
  const v = (await c.call('POST', '/api/visits', { name: '=HYPERLINK("x")', phone: '9866666666' })).json.visit;
  await c.call('POST', '/api/queue/next', {});
  await c.call('POST', `/api/visits/${v.id}/finish`, { diagnosis: 'Cold <b>', meds: [{ n: 'Cetirizine 10', d: '0-0-1', y: 5, note: 'night' }], advice: 'Rest', followup_days: 7 });
  let r = await c.call('GET', `/rx/${v.id}`);
  assert.equal(r.status, 200);
  assert.ok(r.text.includes('Cetirizine 10'));
  assert.ok(r.text.includes('Cold &lt;b&gt;'));
  r = await c.call('GET', '/api/export/visits.csv');
  assert.equal(r.status, 200);
  assert.ok(r.text.includes(`"'=HYPERLINK(""x"")"`), 'formula injection is neutralised');
  assert.equal((await client().call('GET', `/rx/${v.id}`)).status, 302);
});

test('staff accounts are limited', async () => {
  const doc = await newClinic('Staff Clinic');
  assert.equal((await doc.call('POST', '/api/staff', { name: 'Reception', email: 'rec@x.in', password: 'secret123' })).status, 201);
  const st = client();
  assert.equal((await st.call('POST', '/api/login', { email: 'rec@x.in', password: 'secret123' })).status, 200);
  assert.equal((await st.call('POST', '/api/visits', { name: 'Walk In' })).status, 201);
  assert.equal((await st.call('PUT', '/api/clinic', { fee: 1 })).status, 403);
  assert.equal((await st.call('GET', '/api/export/patients.csv')).status, 403);
  const staff = (await doc.call('GET', '/api/staff')).json.staff.find(s => s.role === 'staff');
  await doc.call('DELETE', `/api/staff/${staff.id}`);
  assert.equal((await st.call('GET', '/api/me')).status, 401, 'removed staff is logged out');
});

test('settings validation and account deletion', async () => {
  const c = await newClinic('Del Clinic');
  assert.equal((await c.call('PUT', '/api/clinic', { tz: 'Mars/Base' })).status, 400);
  assert.equal((await c.call('PUT', '/api/clinic', { fee: -5 })).status, 400);
  const r = await c.call('PUT', '/api/clinic', { fee: 400, meds: [{ n: 'Test med', d: '1-0-1', y: 3, note: '' }] });
  assert.equal(r.json.clinic.fee, 400);
  assert.equal(r.json.clinic.meds[0].n, 'Test med');
  assert.equal((await c.call('POST', '/api/clinic/delete', { password: 'wrong' })).status, 400);
  assert.equal((await c.call('POST', '/api/clinic/delete', { password: 'secret123' })).status, 200);
  assert.equal((await c.call('GET', '/api/me')).status, 401);
});
