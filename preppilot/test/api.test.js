'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../src/db');
const { createApp } = require('../src/app');
const { heuristicAnswer } = require('../src/evaluator');

delete process.env.ANTHROPIC_API_KEY; // tests use the built-in scorer
let server, base, db;
const quiet = { log() {}, error() {} };
test.before(async () => {
  db = open(':memory:');
  const app = createApp(db, { log: quiet, showResetLinks: true, rateLimitScale: 100 });
  await new Promise(r => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

function client() {
  let cookie = '';
  return async (method, path, body, { headers = {}, raw } = {}) => {
    const h = { ...headers };
    if (cookie) h.Cookie = cookie;
    if (method !== 'GET' && h['X-PrepPilot'] === undefined) h['X-PrepPilot'] = '1';
    let payload;
    if (raw) payload = raw;
    else if (body !== undefined) { h['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const r = await fetch(base + path, { method, headers: h, body: payload });
    const sc = r.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0].endsWith('=') ? '' : sc.split(';')[0];
    const text = await r.text();
    let json; try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: r.status, json, text, headers: r.headers };
  };
}
let n = 0;
async function newUser(extra = {}) {
  const c = client();
  const email = `u${++n}@test.dev`;
  const roles = (await c('GET', '/api/options')).json.roles;
  const r = await c('POST', '/api/auth/register', { firstName: 'Test', lastName: `User${n}`, email, password: 'secret123', targetRoleId: roles.find(x => x.title === 'Frontend Developer').id, ...extra });
  assert.equal(r.status, 201, r.text);
  return { c, email, user: r.json.user, roles };
}

test('catalog is seeded', async () => {
  const roles = (await client()('GET', '/api/options')).json.roles;
  assert.ok(roles.length >= 5);
  assert.ok(db.prepare('SELECT COUNT(*) n FROM questions').get().n >= 40);
});

test('register, login, logout, auth checks', async () => {
  const { c, email } = await newUser();
  assert.equal((await c('GET', '/api/me')).json.user.email, email);
  assert.equal((await c('POST', '/api/auth/register', { firstName: 'X', email, password: 'secret123' })).status, 409);
  assert.equal((await c('POST', '/api/auth/register', { firstName: 'X', email: 'bad', password: 'secret123' })).status, 400);
  assert.equal((await c('POST', '/api/auth/register', { firstName: 'X', email: 'short@x.dev', password: 'short' })).status, 400);
  await c('POST', '/api/auth/logout');
  assert.equal((await c('GET', '/api/me')).status, 401);
  assert.equal((await c('POST', '/api/auth/login', { email, password: 'wrong-pass' })).status, 401);
  assert.equal((await c('POST', '/api/auth/login', { email: email.toUpperCase(), password: 'secret123' })).status, 200);
  assert.equal((await c('GET', '/api/me')).status, 200);
});

test('state-changing requests need the CSRF header', async () => {
  const { c } = await newUser();
  const r = await c('PUT', '/api/me', { firstName: 'A', email: 'a@b.dev' }, { headers: { 'X-PrepPilot': '' } });
  assert.equal(r.status, 403);
});

test('profile update and password change', async () => {
  const { c, email } = await newUser();
  const r = await c('PUT', '/api/me', { firstName: 'Asha', lastName: 'K', email, experience: '1–3 years', difficulty: 'advanced', targetRoleId: null });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.user.firstName, 'Asha');
  assert.equal(r.json.user.difficulty, 'advanced');
  assert.equal((await c('PUT', '/api/me', { firstName: 'A', email, experience: 'forever' })).status, 400);
  assert.equal((await c('PUT', '/api/me/password', { current: 'nope', next: 'newsecret1' })).status, 400);
  assert.equal((await c('PUT', '/api/me/password', { current: 'secret123', next: 'newsecret1' })).status, 200);
  await c('POST', '/api/auth/logout');
  assert.equal((await c('POST', '/api/auth/login', { email, password: 'newsecret1' })).status, 200);
});

test('password reset flow', async () => {
  const { c, email } = await newUser();
  const r = await c('POST', '/api/auth/forgot', { email });
  assert.ok(r.json.resetLink);
  const token = new URL(r.json.resetLink, base).searchParams.get('token');
  assert.equal((await c('POST', '/api/auth/reset', { token, password: 'brandnew1' })).status, 200);
  assert.equal((await c('POST', '/api/auth/reset', { token, password: 'again1234' })).status, 400, 'token is single-use');
  assert.equal((await c('GET', '/api/me')).status, 401, 'sessions are revoked');
  assert.equal((await c('POST', '/api/auth/login', { email, password: 'brandnew1' })).status, 200);
  const unknown = await c('POST', '/api/auth/forgot', { email: 'nobody@test.dev' });
  assert.equal(unknown.status, 200);
  assert.equal(unknown.json.resetLink, undefined);
});

test('resume upload (txt and docx), analysis and skill match', async () => {
  const { c } = await newUser();
  const text = `Asha Kumar\nasha@example.com · +91 98765 43210\nSummary\nFrontend developer building accessible React apps.\nExperience\nIntern at Acme: built a dashboard in React and TypeScript, cut load time by 40%. Improved Lighthouse score to 95 for 2,000 users.\nEducation\nBCA, 2025\nSkills\nHTML, CSS, JavaScript, Git, REST APIs\n` + 'More detail about projects and teamwork. '.repeat(20);
  let r = await c('POST', '/api/resume', undefined, { raw: Buffer.from(text), headers: { 'Content-Type': 'application/octet-stream', 'X-Filename': 'resume.txt' } });
  assert.equal(r.status, 201, r.text);
  const res = r.json.resume;
  for (const s of ['React', 'TypeScript', 'HTML', 'CSS', 'JavaScript', 'Git']) assert.ok(res.skills.includes(s), s);
  assert.equal(res.sections.email, 'asha@example.com');
  assert.equal(res.sections.name, 'Asha Kumar');
  assert.ok(res.match > 50);
  assert.ok(res.missingSkills.includes('Testing'));
  r = await c('GET', '/api/resume/file');
  assert.equal(r.status, 200);
  assert.equal(r.text, text);

  // A minimal DOCX built by hand (stored, uncompressed zip entry).
  const xml = '<w:document><w:body><w:p><w:r><w:t>Ravi Shah</w:t></w:r></w:p><w:p><w:r><w:t>Python, SQL, Pandas and Tableau dashboards; statistics and data cleaning for 3 teams.</w:t></w:r></w:p></w:body></w:document>';
  const docx = zipStore('word/document.xml', Buffer.from(xml));
  r = await c('POST', '/api/resume', undefined, { raw: docx, headers: { 'Content-Type': 'application/octet-stream', 'X-Filename': 'cv.docx' } });
  assert.equal(r.status, 201, r.text);
  for (const s of ['Python', 'SQL', 'Pandas', 'Tableau', 'Statistics', 'Data Cleaning']) assert.ok(r.json.resume.skills.includes(s), s);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM resumes WHERE user_id = ?').get(r.json.resume && (await c('GET', '/api/me')).json.user.id).n, 1, 'only the latest resume is kept');

  r = await c('POST', '/api/resume', undefined, { raw: Buffer.from([0, 1, 2, 3]), headers: { 'Content-Type': 'application/octet-stream', 'X-Filename': 'x.exe' } });
  assert.equal(r.status, 400);
  assert.equal((await c('DELETE', '/api/resume')).status, 200);
  assert.equal((await c('GET', '/api/resume')).json.resume, null);
});

function zipStore(name, data) {
  const crc = (() => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xffffffff; for (const b of data) x = t[(x ^ b) & 0xff] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; })();
  const nm = Buffer.from(name);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nm.length, 26);
  const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(data.length, 20); cen.writeUInt32LE(data.length, 24); cen.writeUInt16LE(nm.length, 28); cen.writeUInt32LE(0, 42);
  const cdOffset = 30 + nm.length + data.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + nm.length, 12); end.writeUInt32LE(cdOffset, 16);
  return Buffer.concat([local, nm, data, cen, nm, end]);
}

test('full interview: start, answer, skip, finish, report, dashboard', async () => {
  const { c, user } = await newUser();
  let r = await c('POST', '/api/interviews', { roleId: user.targetRoleId, mode: 'video', difficulty: 'beginner', experience: 'Fresher', count: 5 });
  assert.equal(r.status, 201, r.text);
  const iv = r.json.interview;
  assert.equal(iv.questions.length, 5);
  assert.equal(iv.questions[0].text, 'Tell me about yourself.');
  assert.ok(iv.questions.some(q => q.category === 'technical'));
  assert.equal(iv.questions[0].feedback, undefined, 'no feedback before finishing');

  const good = 'I am a final year student. I built three React projects, including a library app used by 200 students. For example, I added caching that cut load time by 40%. I enjoy frontend work and I am looking for a role where I can keep learning.';
  assert.equal((await c('PUT', `/api/interviews/${iv.id}/answers/1`, { answer: good, durationSec: 50 })).status, 200);
  assert.equal((await c('PUT', `/api/interviews/${iv.id}/answers/2`, { skipped: true })).status, 200);
  assert.equal((await c('PUT', `/api/interviews/${iv.id}/answers/3`, { answer: 'um I think maybe', durationSec: 5 })).status, 200);
  assert.equal((await c('PUT', `/api/interviews/${iv.id}/answers/40`, { answer: 'x' })).status, 404);

  // Another user cannot see or touch it.
  const other = await newUser();
  assert.equal((await other.c('GET', `/api/interviews/${iv.id}`)).status, 404);
  assert.equal((await other.c('POST', `/api/interviews/${iv.id}/finish`)).status, 404);

  r = await c('POST', `/api/interviews/${iv.id}/finish`);
  assert.equal(r.status, 200, r.text);
  const done = r.json.interview;
  assert.equal(done.status, 'completed');
  assert.equal(done.evaluator, 'rules');
  assert.ok(done.score > 0 && done.score < 100);
  assert.equal(done.questions[1].score, 0);
  assert.equal(done.questions[1].skipped, true);
  assert.equal(done.questions[3].skipped, true, 'unanswered counts as skipped');
  assert.ok(done.questions[0].score > done.questions[2].score);
  assert.ok(done.questions[0].feedback.strengths.length);
  assert.equal(done.metrics.answered, 2);
  assert.equal((await c('PUT', `/api/interviews/${iv.id}/answers/4`, { answer: 'late' })).status, 409);
  assert.equal((await c('POST', `/api/interviews/${iv.id}/finish`)).json.interview.score, done.score, 'finishing twice is safe');

  const d = (await c('GET', '/api/dashboard')).json;
  assert.equal(d.stats.interviews, 1);
  assert.equal(d.stats.averageScore, done.score);
  assert.ok(d.stats.readiness != null);
  assert.equal(d.recent[0].id, iv.id);
  const career = (await c('GET', '/api/career')).json;
  assert.equal(career.progress.length, 1);
  assert.equal(career.roles.find(x => x.target).readiness, Math.round(done.score * 0.85));
  const recs = (await c('GET', '/api/recommendations')).json.recommendations;
  assert.ok(recs.some(x => x.key === 'resume:upload'));
  await c('POST', '/api/recommendations/done', { key: 'resume:upload' });
  assert.ok((await c('GET', '/api/recommendations')).json.recommendations.find(x => x.key === 'resume:upload').done);

  assert.equal((await c('DELETE', `/api/interviews/${iv.id}`)).status, 200);
  assert.equal((await c('GET', '/api/interviews')).json.interviews.length, 0);
});

test('starting a new interview abandons the running one', async () => {
  const { c, user } = await newUser();
  const a = (await c('POST', '/api/interviews', { roleId: user.targetRoleId, mode: 'voice', count: 3 })).json.interview;
  const b = (await c('POST', '/api/interviews', { roleId: user.targetRoleId, mode: 'video', count: 3 })).json.interview;
  assert.equal((await c('GET', `/api/interviews/${a.id}`)).json.interview.status, 'abandoned');
  assert.equal((await c('GET', `/api/interviews/${b.id}`)).json.interview.status, 'in_progress');
  assert.equal((await c('POST', `/api/interviews/${a.id}/finish`)).status, 409);
  assert.equal((await c('POST', '/api/interviews', { roleId: user.targetRoleId, mode: 'tv' })).status, 400);
});

test('admin endpoints are admin-only and work', async () => {
  const { c } = await newUser();
  assert.equal((await c('GET', '/api/admin/stats')).status, 403);
  const adm = await newUser();
  db.prepare('UPDATE users SET is_admin = 1 WHERE email = ?').run(adm.email);
  const stats = (await adm.c('GET', '/api/admin/stats')).json;
  assert.ok(stats.users >= 2);
  const users = (await adm.c('GET', `/api/admin/users?q=${encodeURIComponent('User')}`)).json.users;
  const target = users.find(u => u.email !== adm.email);
  assert.equal((await adm.c('PATCH', `/api/admin/users/${adm.user.id}`, { status: 'suspended' })).status, 400, 'cannot suspend yourself');

  // Suspending signs the user out and blocks login.
  const victim = await newUser();
  assert.equal((await adm.c('PATCH', `/api/admin/users/${victim.user.id}`, { status: 'suspended' })).status, 200);
  assert.equal((await victim.c('GET', '/api/me')).status, 401);
  assert.equal((await victim.c('POST', '/api/auth/login', { email: victim.email, password: 'secret123' })).status, 403);
  assert.ok(target);

  let r = await adm.c('POST', '/api/admin/roles', { title: 'DevOps Engineer', description: 'Ships things', skills: 'Docker, Linux, AWS' });
  assert.equal(r.status, 201, r.text);
  const roleId = r.json.id;
  assert.equal((await adm.c('POST', '/api/admin/roles', { title: 'devops engineer' })).status, 409);
  for (const text of ['What is a container?', 'Explain CI/CD.', 'How do you roll back a deploy?'])
    assert.equal((await adm.c('POST', `/api/admin/roles/${roleId}/questions`, { text, category: 'technical', difficulty: 'beginner', topic: 'Ops', keywords: 'image, deploy|release' })).status, 201);
  const qs = (await adm.c('GET', `/api/admin/roles/${roleId}/questions`)).json.questions;
  assert.equal(qs.length, 3);
  assert.deepEqual(qs[0].keywords, ['image', 'deploy|release']);
  assert.equal((await adm.c('POST', '/api/admin/roles/general/questions', { text: 'Why us?', category: 'behavioural', difficulty: 'beginner' })).status, 201);

  // The new role is usable by candidates.
  const iv = await c('POST', '/api/interviews', { roleId, mode: 'video', count: 4, difficulty: 'beginner' });
  assert.equal(iv.status, 201, iv.text);
  assert.equal(iv.json.interview.roleTitle, 'DevOps Engineer');
  assert.equal((await adm.c('PATCH', `/api/admin/questions/${qs[0].id}`, { active: false })).status, 200);
  assert.ok((await adm.c('GET', '/api/admin/interviews?status=in_progress')).json.interviews.length >= 1);

  assert.equal((await adm.c('PUT', `/api/admin/roles/${roleId}`, { title: 'DevOps Engineer', skills: 'Docker', active: false })).status, 200);
  assert.ok(!(await c('GET', '/api/options')).json.roles.some(x => x.id === roleId), 'hidden roles are not offered');
});

test('account deletion removes data', async () => {
  const { c, user } = await newUser();
  await c('POST', '/api/interviews', { roleId: user.targetRoleId, mode: 'video', count: 3 });
  assert.equal((await c('DELETE', '/api/me', { password: 'wrong' })).status, 400);
  assert.equal((await c('DELETE', '/api/me', { password: 'secret123' })).status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM interviews WHERE user_id = ?').get(user.id).n, 0);
});

test('pages are served with security headers', async () => {
  const r = await client()('GET', '/login.html');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.match(r.headers.get('permissions-policy'), /camera=\(self\)/);
  assert.equal((await client()('GET', '/dashboard')).status, 200, 'extensionless URLs work');
  assert.equal((await client()('GET', '/nope.html')).status, 404);
  assert.equal((await client()('GET', '/api/nope')).json.error, 'Not found');
});

test('rule-based scorer rewards strong answers and penalises weak ones', () => {
  const kw = ['scope', 'block', 'function', 'hoist', 'reassign'];
  const strong = heuristicAnswer({ category: 'technical', keywords: kw, answer: 'var is function scoped and hoisted, while let and const are block scoped. const cannot be reassigned. For example, in a loop let creates a new binding each iteration, which avoids closure bugs.', duration_sec: 40 });
  const weak = heuristicAnswer({ category: 'technical', keywords: kw, answer: 'um basically like they are kind of the same i think', duration_sec: 10 });
  const skipped = heuristicAnswer({ category: 'technical', keywords: kw, answer: '', skipped: 1 });
  assert.ok(strong.score >= 75, `strong ${strong.score}`);
  assert.ok(weak.score < 40, `weak ${weak.score}`);
  assert.equal(skipped.score, 0);
  assert.ok(weak.improvements.length > 0);
});

test('follow-up questions, model answers and keyword coverage', async () => {
  const { c, user } = await newUser();
  const iv = (await c('POST', '/api/interviews', { roleId: user.targetRoleId, mode: 'voice', count: 3 })).json.interview;
  assert.equal(iv.followups, true);
  const vague = 'It is a thing that I used before.';
  let r = await c('PUT', `/api/interviews/${iv.id}/answers/1`, { answer: vague, final: true });
  assert.equal(r.status, 200);
  assert.ok(r.json.followup, 'a short answer gets a follow-up');
  // Autosaves never trigger a follow-up.
  assert.equal((await c('PUT', `/api/interviews/${iv.id}/answers/2`, { answer: vague })).json.followup, null);
  assert.equal((await c('PUT', `/api/interviews/${iv.id}/answers/1/followup`, { answer: 'More detail: I built a project with it and measured the result.' })).status, 200);
  assert.equal((await c('PUT', `/api/interviews/${iv.id}/answers/2/followup`, { answer: 'x' })).status, 404);
  // A second submit of the same question does not ask again.
  assert.equal((await c('PUT', `/api/interviews/${iv.id}/answers/1`, { answer: vague, final: true })).json.followup, null);
  const done = (await c('POST', `/api/interviews/${iv.id}/finish`)).json.interview;
  const q1 = done.questions[0];
  assert.ok(q1.followupQ && q1.followupA.startsWith('More detail'));
  assert.ok(Array.isArray(q1.feedback.covered) && q1.feedback.covered.length > 0);
  assert.ok(done.questions.some(x => x.modelAnswer && x.modelAnswer.split(' ').length > 40), 'bank questions carry a model answer');

  // Follow-ups can be switched off.
  const iv2 = (await c('POST', '/api/interviews', { roleId: user.targetRoleId, mode: 'voice', count: 3, followups: false })).json.interview;
  assert.equal((await c('PUT', `/api/interviews/${iv2.id}/answers/1`, { answer: vague, final: true })).json.followup, null);
});

test('tailored interviews use the resume and job description; drills stick to one topic', async () => {
  const { c, user, roles } = await newUser();
  assert.equal((await c('POST', '/api/interviews', { roleId: user.targetRoleId, mode: 'voice', count: 6, useResume: true })).status, 400);
  const txt = 'Asha Rao\nasha@example.com\n\nExperience\nFrontend Intern at Acme: rebuilt the checkout page in React, improving conversion by 12% for 30,000 users.\n\nSkills\nReact, JavaScript, HTML, CSS, Git';
  assert.equal((await c('POST', '/api/resume', undefined, { raw: Buffer.from(txt), headers: { 'X-Filename': 'cv.txt' } })).status, 201);
  const iv = (await c('POST', '/api/interviews', { roleId: user.targetRoleId, mode: 'voice', count: 6, useResume: true, jobDescription: 'Looking for a developer with React and TypeScript experience.' })).json.interview;
  assert.equal(iv.questions[0].topic, 'Introduction');
  const sources = iv.questions.map(x => x.source);
  assert.ok(sources.includes('resume') && sources.includes('jd'), sources.join());
  assert.ok(iv.questions.some(x => x.text.includes('TypeScript')));
  assert.ok(iv.questions.some(x => x.text.includes('checkout')));

  const opts = (await c('GET', '/api/options')).json;
  const fe = opts.roles.find(r => r.id === user.targetRoleId);
  const topic = fe.topics.find(t => t.questions >= 3).topic;
  const drill = (await c('POST', '/api/interviews', { roleId: fe.id, mode: 'voice', count: 5, focus: topic })).json.interview;
  assert.equal(drill.kind, 'drill');
  assert.ok(drill.questions.every(x => x.topic === topic));
  assert.equal((await c('POST', '/api/interviews', { roleId: roles[0].id, mode: 'voice', focus: 'No such topic' })).status, 400);
});

test('retry a question, share a report, habit stats', async () => {
  const { c, user } = await newUser();
  const iv = (await c('POST', '/api/interviews', { roleId: user.targetRoleId, mode: 'video', count: 3, followups: false })).json.interview;
  for (const x of iv.questions) await c('PUT', `/api/interviews/${iv.id}/answers/${x.position}`, { answer: 'Short answer.' });
  const done = (await c('POST', `/api/interviews/${iv.id}/finish`)).json.interview;
  const target = done.questions[1];

  const retry = (await c('POST', '/api/interviews/retry', { answerId: target.answerId })).json.interview;
  assert.equal(retry.kind, 'retry');
  assert.equal(retry.questions.length, 1);
  assert.equal(retry.questions[0].text, target.text);
  assert.equal(retry.retryOf.answerId, target.answerId);
  const other = await newUser();
  assert.equal((await other.c('POST', '/api/interviews/retry', { answerId: target.answerId })).status, 404);
  await c('PUT', `/api/interviews/${retry.id}/answers/1`, { answer: 'A much longer answer. For example, in my last project I used this to fix a slow page, and as a result load time dropped by 40 percent for our users.' });
  const rdone = (await c('POST', `/api/interviews/${retry.id}/finish`)).json.interview;
  assert.equal(rdone.retryOf.score, target.score);
  // Retries don't change the headline average.
  const dash = (await c('GET', '/api/dashboard?tz=-330')).json;
  assert.equal(dash.stats.interviews, 1);
  assert.equal(dash.stats.averageScore, done.score);
  assert.equal(dash.activity.streak, 1);
  assert.equal(dash.activity.thisWeek, 2);
  assert.equal(dash.activity.calendar.length >= 78, true);
  assert.ok(dash.checklist.items.find(i => i.key === 'retry').done);

  // Sharing
  assert.equal((await c('POST', `/api/interviews/${retry.id}/share`)).status, 200);
  const share = (await c('POST', `/api/interviews/${iv.id}/share`)).json;
  const anon = client();
  const pub = await anon('GET', `/api/shared/${share.token}`);
  assert.equal(pub.status, 200);
  assert.equal(pub.json.candidate, 'Test');
  assert.equal(pub.json.interview.id, undefined);
  assert.ok(!JSON.stringify(pub.json).includes(user.email));
  assert.equal((await anon('GET', `/r/${share.token}`)).status, 200);
  await c('DELETE', `/api/interviews/${iv.id}/share`);
  assert.equal((await anon('GET', `/api/shared/${share.token}`)).status, 404);
  assert.equal((await anon('GET', '/api/shared/short')).status, 404);
});

test('one-click demo account', async () => {
  const c = client();
  const r = await c('POST', '/api/auth/demo');
  assert.equal(r.status, 201);
  assert.equal(r.json.user.isDemo, true);
  const dash = (await c('GET', '/api/dashboard')).json;
  assert.ok(dash.stats.interviews >= 4 && dash.hasResume);
  assert.ok(dash.activity.streak >= 1);
  const list = (await c('GET', '/api/interviews')).json.interviews;
  const rep = (await c('GET', `/api/interviews/${list[0].id}`)).json.interview;
  assert.ok(rep.questions.every(x => x.modelAnswer));
  assert.equal((await c('PUT', '/api/me/password', { current: 'x', next: 'whatever123' })).status, 400);
  // Demo users stay out of admin numbers.
  const { createDemoUser } = require('../src/demo');
  assert.equal(typeof createDemoUser, 'function');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users WHERE is_demo = 1').get().n >= 1, true);
  assert.equal((await c('DELETE', '/api/me', {})).status, 200);
});
