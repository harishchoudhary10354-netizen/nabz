(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rupee = n => '₹' + Number(n || 0).toLocaleString('en-IN');
const fmtDay = (d, opts = { day: 'numeric', month: 'short' }) => d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { ...opts, timeZone: 'UTC' }) : '';
const ORIGIN = location.origin;
const DEFAULT_MEDS = [
  { n: 'Paracetamol 650 mg tab', d: '1-0-1', y: 3, note: 'After food, if fever' },
  { n: 'Cetirizine 10 mg tab', d: '0-0-1', y: 5, note: 'At night' },
  { n: 'Pantoprazole 40 mg tab', d: '1-0-0', y: 7, note: 'Before breakfast' },
  { n: 'ORS sachet', d: 'As directed', y: 3, note: '1 sachet in 1 L water' },
  { n: 'Amoxicillin 500 mg cap', d: '1-1-1', y: 5, note: 'After food' },
  { n: 'Amlodipine 5 mg tab', d: '1-0-0', y: 30, note: '' },
  { n: 'Metformin 500 mg tab', d: '1-0-1', y: 30, note: 'After food' },
  { n: 'Telmisartan 40 mg tab', d: '1-0-0', y: 30, note: '' },
];
const DOSES = ['1-0-0', '0-1-0', '0-0-1', '1-0-1', '1-1-1', '1-1-0', '0-1-1', '1-1-1-1', 'SOS', 'Once a week', 'As directed'];
const CONDS = ['', 'Diabetes', 'Hypertension', 'Diabetes + Hypertension', 'Thyroid', 'Asthma / COPD', 'Heart disease', 'Other chronic'];

let ME = null, Q = null, lastDone = null, cx = null, pollT = null, draftT = null;

// ---------- api ----------
async function api(method, url, body) {
  const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Nabz': '1' }, body: body ? JSON.stringify(body) : undefined });
  let data = {};
  try { data = await r.json(); } catch { /* not json */ }
  if (r.status === 401 && !url.startsWith('/api/login')) { ME = null; go('login'); throw new Error(data.error || 'Please log in'); }
  if (!r.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}
let tt;
function toast(m, bad) { const t = $('#toast'); t.textContent = m; t.classList.toggle('bad', !!bad); t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), bad ? 4500 : 2800); }
const fail = e => toast(e.message || String(e), true);

// ---------- WhatsApp click-to-chat ----------
const wa = (phone, text) => phone ? `https://wa.me/${encodeURIComponent(phone)}?text=${encodeURIComponent(text)}` : '';
const waBtn = (phone, text, label, cls = 'sm wa', attrs = '') => phone ? `<a class="btn ${cls}" target="_blank" rel="noopener" href="${esc(wa(phone, text))}" ${attrs}>${esc(label)}</a>` : '';
function rxMessage(v, p) {
  const c = ME.clinic, vit = Object.entries(v.vitals || {}).map(([k, x]) => `${{ bp: 'BP', pulse: 'Pulse', sugar: 'Sugar', temp: 'Temp', spo2: 'SpO2', wt: 'Wt' }[k] || k} ${x}`).join(', ');
  return [`*${c.name}* — ${c.doctor_name}`, `Prescription for ${p.name}, ${fmtDay(v.day, { day: 'numeric', month: 'short', year: 'numeric' })}`, vit && `Vitals: ${vit}`, v.diagnosis && `Diagnosis: ${v.diagnosis}`, '',
    ...(v.meds || []).map((m, i) => `${i + 1}. ${m.n} — ${m.d}${m.y ? ` × ${m.y} days` : ''}${m.note ? ` (${m.note})` : ''}`), '',
    v.advice && `Advice: ${v.advice}`, v.followup_date && `Next visit: ${fmtDay(v.followup_date, { weekday: 'short', day: 'numeric', month: 'short' })}. Get a token: ${ORIGIN}/c/${c.slug}`].filter(x => x !== false && x != null).join('\n').replace(/\n{3,}/g, '\n\n');
}
const tokenMsg = v => `Namaste ${v.patient.name}, your token at ${ME.clinic.name} is *${v.token}*. See your turn live: ${ORIGIN}/t/${v.code}`;
const nearMsg = v => `Namaste ${v.patient.name}, your turn (token ${v.token}) at ${ME.clinic.name} is coming soon. Please reach the clinic now.`;
const fuMsg = f => `Namaste ${f.name}, this is ${ME.clinic.name}. Your ${f.reason ? f.reason + ' ' : ''}check-up with ${ME.clinic.doctor_name} is due on ${fmtDay(f.due_date)}. Get a token from home: ${ORIGIN}/c/${ME.clinic.slug}`;

// ---------- routing ----------
const VIEWS = { queue: 'Queue', consult: 'Consult', patients: 'Patients', followups: 'Follow-ups', reports: 'Reports', settings: 'Settings' };
function go(r) { if (location.hash !== '#' + r) location.hash = r; else render(); }
function route() { const h = decodeURIComponent(location.hash.slice(1)); const [name, arg] = h.split('/'); return { name: name || 'queue', arg }; }
function nav(cur) {
  const due = Q?.stats?.followups_due || 0;
  $('#nav').innerHTML = Object.entries(VIEWS).map(([k, v]) => `<a href="#${k}" ${k === cur ? 'aria-current="page"' : ''}>${v}${k === 'queue' && Q ? ` <span class="n">${Q.waiting.length}</span>` : ''}${k === 'followups' && due ? ` <span class="n">${due}</span>` : ''}</a>`).join('');
}

async function render() {
  clearInterval(pollT);
  const r = route();
  if (!ME && !['login', 'signup'].includes(r.name)) {
    try { ME = await api('GET', '/api/me'); } catch { return; }
  }
  if (ME && ['login', 'signup'].includes(r.name)) return go('queue');
  $('#hdr').hidden = !ME;
  if (ME) { $('#clinicName').textContent = `${ME.clinic.name} · ${ME.user.name}`; nav(r.name === 'patient' ? 'patients' : r.name); }
  const v = $('#view');
  try {
    if (r.name === 'login') v.innerHTML = vLogin();
    else if (r.name === 'signup') v.innerHTML = vSignup();
    else if (r.name === 'queue') await vQueue(v);
    else if (r.name === 'consult') await vConsult(v);
    else if (r.name === 'patients') await vPatients(v);
    else if (r.name === 'patient') await vPatient(v, r.arg);
    else if (r.name === 'followups') await vFollowups(v, r.arg);
    else if (r.name === 'reports') await vReports(v, r.arg);
    else if (r.name === 'settings') await vSettings(v);
    else if (r.name === 'poster') vPoster(v);
    else go('queue');
  } catch (e) { if (ME) v.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
}
window.addEventListener('hashchange', render);

// ---------- auth views ----------
function vLogin() {
  return `<section class="auth"><h1>Log in to Nabz</h1><p class="mute">Your clinic's OPD desk.</p><div id="aerr"></div>
  <form id="loginF"><div><label for="le">Email</label><input id="le" type="email" autocomplete="username" required></div>
  <div><label for="lp">Password</label><input id="lp" type="password" autocomplete="current-password" required></div>
  <div><button class="pri" style="width:100%">Log in</button></div></form>
  <p>New clinic? <a href="#signup">Create an account</a></p></section>`;
}
function vSignup() {
  return `<section class="auth"><h1>Set up your clinic</h1><p class="mute">Takes one minute. You can change everything later in Settings.</p><div id="aerr"></div>
  <form id="signupF">
  <div><label for="sc">Clinic name</label><input id="sc" required maxlength="100" placeholder="e.g. Sharma Clinic"></div>
  <div><label for="sd">Doctor's name as on prescription</label><input id="sd" required maxlength="100" placeholder="e.g. Dr. Anita Sharma"></div>
  <div class="f" style="margin:14px 0 0"><div><label for="sq">Qualification</label><input id="sq" maxlength="100" placeholder="MBBS"></div><div><label for="sr">Registration no.</label><input id="sr" maxlength="60"></div></div>
  <div><label for="sph">Clinic mobile</label><input id="sph" inputmode="tel" maxlength="16"></div>
  <div><label for="se">Email (for login)</label><input id="se" type="email" required autocomplete="username"></div>
  <div><label for="sp">Password (8+ characters)</label><input id="sp" type="password" minlength="8" required autocomplete="new-password"></div>
  <div><button class="pri" style="width:100%">Create clinic account</button></div></form>
  <p>Already have an account? <a href="#login">Log in</a></p></section>`;
}

// ---------- queue ----------
function statsHtml(s) {
  return `<div class="stats"><div class="stat"><b>${s.seen}</b><span>Seen today</span></div><div class="stat"><b>${Q.waiting.length}</b><span>Waiting</span></div>
  <div class="stat"><b>${rupee(s.collected)}</b><span>Collected · UPI ${rupee(s.upi)} · Cash ${rupee(s.cash)}</span></div>
  <div class="stat"><b>${rupee(s.recovered_fee)}</b><span>From ${s.recovered_n} follow-up return${s.recovered_n === 1 ? '' : 's'} this month</span></div></div>`;
}
async function loadQueue() { Q = await api('GET', '/api/queue'); return Q; }
async function vQueue(v) {
  await loadQueue();
  v.innerHTML = `<div id="qstats"></div><div class="grid"><div class="stackp"><div id="qboard"></div>
  <div class="panel"><h3>Add patient</h3>
  <form id="walkF" autocomplete="off"><div class="f">
  <div class="w2"><label for="wp">Mobile (finds returning patients)</label><input id="wp" inputmode="tel" maxlength="16" list="pmatch"><datalist id="pmatch"></datalist></div>
  <div class="w2"><label for="wn">Name</label><input id="wn" required maxlength="100"></div>
  <div><label for="wa">Age</label><input id="wa" inputmode="numeric" maxlength="3"></div>
  <div><label for="ws">Sex</label><select id="ws"><option value=""></option><option>M</option><option>F</option><option>Other</option></select></div>
  <div class="w2"><label for="wc">Complaint</label><input id="wc" maxlength="300" placeholder="e.g. fever, cough"></div></div>
  <input type="hidden" id="wpid"><div id="wmatch" class="m"></div>
  <button class="pri" id="walkBtn">Give token</button></form></div></div>
  <div class="panel" id="qlist"></div></div>`;
  drawQueue();
  pollT = setInterval(async () => { try { await loadQueue(); drawQueue(); } catch { /* offline */ } }, 15000);
}
function drawQueue() {
  if (!$('#qboard')) return;
  const s = Q.serving;
  nav('queue');
  $('#qstats').innerHTML = statsHtml(Q.stats);
  $('#walkBtn') && ($('#walkBtn').textContent = 'Give token');
  $('#qboard').innerHTML = `<div class="board" aria-live="polite"><div class="lbl">Now serving</div><div class="tok">${s ? esc(s.token) : '—'}</div>
  <div class="who">${s ? `${esc(s.patient.name)}${s.patient.age != null ? ', ' + esc(s.patient.age) : ''} ${esc(s.patient.sex)}<small>${esc(s.complaint || '—')} · in room ${Math.max(0, Math.floor((Date.now() - s.called_at) / 60000))} min</small>` : 'Room is free<small>Call the next patient when ready</small>'}</div>
  <div class="row">${s ? `<a class="btn pri" href="#consult">Open consult</a><button data-a="skip" data-id="${s.id}">Not present, move back</button>` : `<button class="pri" data-a="next" ${Q.waiting.length ? '' : 'disabled'}>Call next patient</button>`}</div>
  ${Q.waiting.length ? `<div class="nexts">${Q.waiting.slice(0, 4).map(w => `<div><b>${esc(w.token)}</b>${esc(w.patient.name.split(' ')[0])}</div>`).join('')}</div>` : ''}
  <div class="lbl">Patients follow the queue at <a style="color:#9fb4ff" href="/c/${esc(ME.clinic.slug)}" target="_blank" rel="noopener">${esc(ORIGIN.replace(/^https?:\/\//, ''))}/c/${esc(ME.clinic.slug)}</a></div></div>`;
  $('#qlist').innerHTML = `<div class="row between"><h2>Waiting · ${Q.waiting.length}</h2><span class="m">~${Q.avg} min per patient</span></div>` + (Q.waiting.length ? `<ol class="list">${Q.waiting.map((w, i) => `<li>
    <span class="t">${esc(w.token)}</span>
    <div><b>${esc(w.patient.name)}</b>${w.patient.age != null ? ', ' + esc(w.patient.age) : ''} ${esc(w.patient.sex)} ${w.source === 'online' ? '<span class="tag sent">Online</span>' : ''}
    <div class="m">${esc(w.complaint || '—')}${w.patient.chronic ? ' · ' + esc(w.patient.chronic) : ''} · came ${new Date(w.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</div></div>
    <div class="wait"><b>~${w.wait_min} min</b></div>
    <div class="acts">${i ? `<button class="sm" data-a="up" data-id="${w.id}">Move up</button>` : ''}${!Q.serving ? `<button class="sm" data-a="call" data-id="${w.id}">Call now</button>` : ''}
    ${i < 3 ? waBtn(w.patient.phone, nearMsg(w), 'WhatsApp: turn near') : ''}${waBtn(w.patient.phone, tokenMsg(w), 'Send token link', 'sm')}
    <button class="sm danger" data-a="cancel" data-id="${w.id}">Remove</button></div></li>`).join('')}</ol>` : '<p class="empty">No one waiting. Add walk-ins on the left, or share your booking link with patients.</p>');
}

// ---------- consult ----------
async function vConsult(v) {
  await loadQueue();
  const s = Q.serving;
  const doneBar = lastDone ? `<div class="done-bar row between"><span>Finished <b>token ${esc(lastDone.token)} · ${esc(lastDone.patient.name)}</b></span><span class="row">
    <a class="btn sm" href="/rx/${lastDone.id}" target="_blank" rel="noopener">Print Rx</a>${waBtn(lastDone.patient.phone, rxMessage(lastDone, lastDone.patient), 'Send Rx on WhatsApp')}</span></div>` : '';
  if (!s) {
    v.innerHTML = `<div style="padding-top:16px">${doneBar}</div><div class="panel" style="margin:8px 0 40px"><h2>No patient in the room</h2><p class="mute">${Q.waiting.length} waiting.</p>
      <button class="pri" data-a="next" ${Q.waiting.length ? '' : 'disabled'}>Call next patient</button></div>`;
    return;
  }
  const d = await api('GET', `/api/visits/${s.id}`);
  const vis = d.visit, p = vis.patient;
  const nextFu = vis.followup_date ? Math.round((Date.parse(vis.followup_date) - Date.parse(vis.day)) / 864e5) : 0;
  cx = { id: vis.id, vitals: { ...vis.vitals }, diagnosis: vis.diagnosis, advice: vis.advice, meds: vis.meds.map(m => ({ ...m })), followup_days: nextFu, chronic: p.chronic, allergies: p.allergies, fee: ME.clinic.fee, pay_mode: 'UPI', history: d.history };
  const favs = ME.clinic.meds.length ? ME.clinic.meds : DEFAULT_MEDS;
  v.innerHTML = `<div style="padding-top:16px">${doneBar}</div><div class="grid g3"><div class="panel">
  <div class="row between"><h2>Token ${esc(vis.token)} · ${esc(p.name)}</h2><span class="m">${p.age != null ? esc(p.age) + ' y' : ''} ${esc(p.sex)}</span></div>
  <p class="m" style="margin:4px 0 0">${esc(vis.complaint || 'No complaint noted')}</p>
  <div class="f">${[['bp', 'BP', '120/80'], ['pulse', 'Pulse', '/min'], ['sugar', 'Sugar mg/dL', 'RBS'], ['temp', 'Temp °F', '98.6'], ['spo2', 'SpO₂ %', '98'], ['wt', 'Weight kg', '']].map(([k, l, ph]) => `<div><label for="v-${k}">${l}</label><input id="v-${k}" data-vit="${k}" maxlength="20" value="${esc(cx.vitals[k])}" placeholder="${ph}"></div>`).join('')}</div>
  <label for="c-dx">Diagnosis</label><input id="c-dx" data-cx="diagnosis" maxlength="300" value="${esc(cx.diagnosis)}">
  <div class="row between" style="margin-top:16px"><h3>Medicines</h3>${d.history[0]?.meds?.length ? `<button class="sm" data-a="repeat">Repeat last visit's medicines</button>` : ''}</div>
  <div class="chips">${favs.map((m, i) => `<button class="chip" data-a="addmed" data-i="${i}">+ ${esc(m.n.replace(/ (tab|cap|sachet|syp)$/i, ''))}</button>`).join('')}<button class="chip" data-a="addmed" data-i="-1">+ Other</button></div>
  <div id="medlist"></div>
  <label for="c-adv" style="margin-top:14px">Advice</label><textarea id="c-adv" data-cx="advice" maxlength="1000">${esc(cx.advice)}</textarea>
  <div class="f">
  <div><label for="c-fu">Next visit</label><select id="c-fu" data-cx="followup_days">${[[0, 'None'], [3, '3 days'], [5, '5 days'], [7, '1 week'], [15, '15 days'], [30, '1 month'], [60, '2 months'], [90, '3 months']].map(([n, l]) => `<option value="${n}" ${n === cx.followup_days ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
  <div><label for="c-ch">Chronic condition</label><select id="c-ch" data-cx="chronic">${[...new Set([...CONDS, cx.chronic])].map(c => `<option value="${esc(c)}" ${c === cx.chronic ? 'selected' : ''}>${esc(c || 'None')}</option>`).join('')}</select></div>
  <div class="w2"><label for="c-al">Allergies</label><input id="c-al" data-cx="allergies" maxlength="200" value="${esc(cx.allergies)}" placeholder="None known"></div>
  <div><label for="c-fee">Fee ₹</label><input id="c-fee" data-cx="fee" inputmode="numeric" value="${esc(cx.fee)}"></div>
  <div><label for="c-pm">Paid by</label><select id="c-pm" data-cx="pay_mode">${['UPI', 'Cash', 'Card', 'Free'].map(m => `<option>${m}</option>`).join('')}</select></div></div>
  <div class="row"><button class="pri" data-a="finish">Finish and call next</button><button data-a="finish1">Finish only</button><button data-a="skip" data-id="${vis.id}">Not present</button><span class="m" id="saved"></span></div>
  <p class="m">Presets are shortcuts only. Check every medicine and dose before finishing.</p></div>
  <div class="panel"><h3>Past visits</h3>${d.history.length ? d.history.map(h => `<div class="hist"><div class="row between"><b>${fmtDay(h.day, { day: 'numeric', month: 'short', year: 'numeric' })}</b><a class="sm" href="/rx/${h.id}" target="_blank" rel="noopener">Rx</a></div>
    <div>${esc(h.diagnosis || '—')}</div><div class="m">${esc(Object.entries(h.vitals).map(e => e.join(' ')).join(' · '))}</div><div class="m">${esc(h.meds.map(m => `${m.n} ${m.d}`).join('; '))}</div></div>`).join('') : '<p class="empty">First visit.</p>'}
  <p><a href="#patient/${p.id}">Open patient record</a></p></div></div>`;
  drawMeds();
}
function drawMeds() {
  const el = $('#medlist'); if (!el) return;
  el.innerHTML = cx.meds.length ? cx.meds.map((m, i) => `<div class="med"><div class="nm"><label for="mn${i}">Medicine</label><input id="mn${i}" data-med="${i}" data-k="n" value="${esc(m.n)}" maxlength="120"></div>
  <div><label for="md${i}">Dose</label><select id="md${i}" data-med="${i}" data-k="d">${[...new Set([...DOSES, m.d])].map(x => `<option ${x === m.d ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
  <div><label for="my${i}">Days</label><input id="my${i}" data-med="${i}" data-k="y" inputmode="numeric" value="${esc(m.y ?? '')}"></div>
  <div class="nt"><label for="mt${i}">Instructions</label><input id="mt${i}" data-med="${i}" data-k="note" value="${esc(m.note)}" maxlength="120"></div>
  <button class="sm danger" data-a="delmed" data-i="${i}" aria-label="Remove medicine ${i + 1}">✕</button></div>`).join('') : '<p class="m">Tap a medicine above to add it.</p>';
}
function consultBody() {
  return { vitals: cx.vitals, diagnosis: cx.diagnosis, advice: cx.advice, meds: cx.meds.map(m => ({ ...m, y: m.y === '' || m.y == null ? null : Number(m.y) })), followup_days: Number(cx.followup_days) || 0, chronic: cx.chronic, allergies: cx.allergies, fee: cx.fee === '' ? 0 : Number(cx.fee), pay_mode: cx.pay_mode };
}
function scheduleDraft() {
  clearTimeout(draftT);
  const s = $('#saved'); if (s) s.textContent = '';
  draftT = setTimeout(async () => {
    if (!cx) return;
    try { await api('POST', `/api/visits/${cx.id}/draft`, consultBody()); const el = $('#saved'); if (el) el.textContent = 'Draft saved'; } catch (e) { fail(e); }
  }, 1200);
}
async function finish(callNext) {
  clearTimeout(draftT);
  const r = await api('POST', `/api/visits/${cx.id}/finish`, { ...consultBody(), call_next: callNext });
  lastDone = r.visit; cx = null; Q = { ...r.queue, stats: r.stats };
  toast(`Token ${r.visit.token} finished`);
  render();
}

// ---------- patients ----------
async function vPatients(v) {
  v.innerHTML = `<div class="row between" style="padding:18px 0 8px"><h1>Patients</h1></div>
  <input id="psearch" type="search" placeholder="Search by name or mobile" aria-label="Search patients" style="max-width:420px"><div id="plist" class="scroll" style="margin:14px 0 48px"></div>`;
  await searchPatients('');
}
async function searchPatients(term) {
  const d = await api('GET', '/api/patients?q=' + encodeURIComponent(term));
  const el = $('#plist'); if (!el) return;
  el.innerHTML = d.patients.length ? `<table class="stack"><thead><tr><th>Name</th><th>Mobile</th><th>Age</th><th>Condition</th><th>Last visit</th><th class="num">Visits</th></tr></thead><tbody>
  ${d.patients.map(p => `<tr><td data-l="Name"><a href="#patient/${p.id}"><b>${esc(p.name)}</b></a></td><td data-l="Mobile">${p.phone ? '+' + esc(p.phone) : '—'}</td><td data-l="Age">${esc(p.age ?? '')} ${esc(p.sex)}</td><td data-l="Condition">${esc(p.chronic || '—')}</td><td data-l="Last visit">${fmtDay(p.last_visit) || '—'}</td><td class="num" data-l="Visits">${p.visits}</td></tr>`).join('')}</tbody></table>`
    : `<p class="empty">${term ? 'No patient matches.' : 'No patients yet. They are added when you give a token.'}</p>`;
}
async function vPatient(v, id) {
  const d = await api('GET', `/api/patients/${Number(id)}`);
  const p = d.patient;
  v.innerHTML = `<p style="padding-top:16px"><a href="#patients">← Patients</a></p><div class="grid"><div class="panel"><h2>${esc(p.name)}</h2>
  <form id="patF" data-id="${p.id}"><div class="f">
  <div class="w2"><label for="pn">Name</label><input id="pn" value="${esc(p.name)}" required maxlength="100"></div>
  <div class="w2"><label for="pp">Mobile</label><input id="pp" value="${esc(p.phone)}" inputmode="tel" maxlength="16"></div>
  <div><label for="pa">Age</label><input id="pa" value="${esc(p.age ?? '')}" inputmode="numeric"></div>
  <div><label for="ps">Sex</label><select id="ps">${['', 'M', 'F', 'Other'].map(x => `<option ${x === p.sex ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
  <div class="w2"><label for="pc">Chronic condition</label><input id="pc" value="${esc(p.chronic)}" maxlength="80"></div>
  <div class="w2"><label for="pal">Allergies</label><input id="pal" value="${esc(p.allergies)}" maxlength="200"></div></div>
  <div class="row"><button class="pri">Save</button><button type="button" data-a="enqueue" data-id="${p.id}">Give token today</button>${waBtn(p.phone, `Namaste ${p.name}, `, 'WhatsApp', 'wa')}</div></form></div>
  <div class="panel"><h3>Visits · ${d.visits.length}</h3>${d.visits.length ? d.visits.map(h => `<div class="hist"><div class="row between"><b>${fmtDay(h.day, { day: 'numeric', month: 'short', year: 'numeric' })}</b><span class="row"><span class="m">${h.fee != null ? rupee(h.fee) : ''}</span><a class="btn sm" href="/rx/${h.id}" target="_blank" rel="noopener">Rx</a></span></div>
  <div>${esc(h.diagnosis || h.complaint || '—')}</div><div class="m">${esc(Object.entries(h.vitals).map(e => e.join(' ')).join(' · '))}</div><div class="m">${esc(h.meds.map(m => `${m.n} ${m.d}${m.y ? ' × ' + m.y + 'd' : ''}`).join('; '))}</div></div>`).join('') : '<p class="empty">No completed visits yet.</p>'}</div></div>`;
}

// ---------- follow-ups ----------
async function vFollowups(v, f = 'due') {
  const d = await api('GET', '/api/followups?filter=' + encodeURIComponent(f));
  const tag = r => r.status === 'returned' ? `<span class="tag back">Came back${r.returned_fee != null ? ' · ' + rupee(r.returned_fee) : ''}</span>` : r.status === 'dismissed' ? '<span class="tag">Dismissed</span>'
    : r.days < 0 ? `<span class="tag over">${-r.days} day${r.days === -1 ? '' : 's'} overdue</span>` : r.days === 0 ? '<span class="tag due">Due today</span>' : `<span class="tag due">In ${r.days} day${r.days === 1 ? '' : 's'}</span>`;
  v.innerHTML = `<div style="padding:18px 0 4px"><h1>Follow-ups</h1><p class="mute" style="max-width:70ch">Patients whose next visit is due. A reminder opens WhatsApp with the message ready to send. When the patient comes back and you finish their consult, they leave this list automatically.</p></div>
  <div class="tabs">${[['due', 'Due in next 3 days'], ['upcoming', 'Upcoming'], ['returned', 'Came back'], ['all', 'All']].map(([k, l]) => `<button aria-pressed="${k === f}" data-a="fu-tab" data-f="${k}">${l}</button>`).join('')}</div>
  <div class="scroll" style="margin-bottom:48px">${d.followups.length ? `<table class="stack"><thead><tr><th>Patient</th><th>Reason</th><th>Last visit</th><th>Due</th><th>Status</th><th></th></tr></thead><tbody>
  ${d.followups.map(r => `<tr><td data-l="Patient"><a href="#patient/${r.patient_id}"><b>${esc(r.name)}</b></a><div class="m">${r.phone ? '+' + esc(r.phone) : 'No mobile'}</div></td><td data-l="Reason">${esc(r.reason || '—')}</td><td data-l="Last visit">${fmtDay(r.last_visit)}</td><td data-l="Due">${fmtDay(r.due_date)}</td>
  <td data-l="Status">${tag(r)}${r.reminded_at ? `<div class="m">Reminded ${new Date(r.reminded_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</div>` : ''}</td>
  <td data-l=""><div class="row" style="justify-content:flex-end">${r.status === 'open' ? `${waBtn(r.phone, fuMsg(r), r.reminded_at ? 'Remind again' : 'Send reminder', 'sm wa', `data-remind="${r.id}"`)}<button class="sm" data-a="fu-dismiss" data-id="${r.id}">Dismiss</button>` : `<button class="sm" data-a="fu-reopen" data-id="${r.id}">Reopen</button>`}</div></td></tr>`).join('')}</tbody></table>`
    : `<p class="empty">${f === 'due' ? 'Nobody is due right now.' : 'Nothing here yet.'} Follow-ups are created when you set a next visit in a consult.</p>`}</div>`;
}

// ---------- reports ----------
async function vReports(v, days = '30') {
  const d = await api('GET', '/api/reports?days=' + (Number(days) || 30));
  const tot = d.days.reduce((a, r) => ({ p: a.p + r.patients, c: a.c + r.collected, o: a.o + r.online, u: a.u + r.upi, k: a.k + r.cash }), { p: 0, c: 0, o: 0, u: 0, k: 0 });
  const max = Math.max(1, ...d.days.map(r => r.patients));
  v.innerHTML = `<div class="row between" style="padding:18px 0 4px"><h1>Reports</h1><div class="tabs">${[7, 30, 90].map(n => `<button aria-pressed="${String(n) === String(days)}" data-a="rep" data-d="${n}">${n} days</button>`).join('')}</div></div>
  <div class="stats"><div class="stat"><b>${tot.p}</b><span>Patients seen</span></div><div class="stat"><b>${rupee(tot.c)}</b><span>Collected · UPI ${rupee(tot.u)} · Cash ${rupee(tot.k)}</span></div>
  <div class="stat"><b>${d.new_patients}</b><span>New patients</span></div><div class="stat"><b>${d.followups_returned}</b><span>Follow-up returns · ${rupee(d.followups_fee)}</span></div>
  <div class="stat"><b>${d.median_wait == null ? '—' : d.median_wait + ' min'}</b><span>Typical wait to be called</span></div></div>
  <div class="scroll" style="margin-bottom:48px">${d.days.length ? `<table><thead><tr><th>Day</th><th class="num">Patients</th><th style="width:40%"></th><th class="num">Online</th><th class="num">Collected</th></tr></thead><tbody>
  ${d.days.slice().reverse().map(r => `<tr><td>${fmtDay(r.day, { weekday: 'short', day: 'numeric', month: 'short' })}</td><td class="num">${r.patients}</td><td><div class="bar" style="width:${(r.patients / max * 100).toFixed(1)}%"></div></td><td class="num">${r.online}</td><td class="num">${rupee(r.collected)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No completed visits in this period.</p>'}</div>`;
}

// ---------- settings ----------
async function vSettings(v) {
  const c = ME.clinic, doc = ME.user.role === 'doctor';
  const staff = doc ? (await api('GET', '/api/staff')).staff : [];
  const link = `${ORIGIN}/c/${c.slug}`;
  v.innerHTML = `<div style="padding:18px 0 4px"><h1>Settings</h1></div><div class="grid">
  <div class="stackp">${doc ? `<form class="panel" id="clinicF"><h2>Clinic and prescription header</h2><div class="f">
  <div class="w2"><label for="s-name">Clinic name</label><input id="s-name" value="${esc(c.name)}" required maxlength="100"></div>
  <div class="w2"><label for="s-doc">Doctor name</label><input id="s-doc" value="${esc(c.doctor_name)}" required maxlength="100"></div>
  <div><label for="s-q">Qualification</label><input id="s-q" value="${esc(c.qualification)}" maxlength="100"></div>
  <div><label for="s-reg">Registration no.</label><input id="s-reg" value="${esc(c.reg_no)}" maxlength="60"></div>
  <div class="w2"><label for="s-addr">Address</label><input id="s-addr" value="${esc(c.address)}" maxlength="300"></div>
  <div><label for="s-ph">Clinic mobile</label><input id="s-ph" value="${esc(c.phone)}" inputmode="tel" maxlength="16"></div>
  <div class="w2"><label for="s-tim">Timings</label><input id="s-tim" value="${esc(c.timings)}" maxlength="200"></div>
  <div><label for="s-fee">Consult fee ₹</label><input id="s-fee" value="${esc(c.fee)}" inputmode="numeric"></div>
  <div><label for="s-avg">Minutes per patient</label><input id="s-avg" value="${esc(c.avg_consult)}" inputmode="numeric"></div>
  <div class="w2"><label for="s-tz">Time zone</label><input id="s-tz" value="${esc(c.tz)}" maxlength="60"></div></div>
  <label style="font-weight:400"><input type="checkbox" id="s-book" ${c.booking_open ? 'checked' : ''}> Patients can take tokens online</label>
  <label for="s-meds" style="margin-top:14px">Favourite medicines, one per line: name | dose | days | instructions</label>
  <textarea id="s-meds" rows="8">${esc((c.meds.length ? c.meds : DEFAULT_MEDS).map(m => [m.n, m.d, m.y, m.note].join(' | ')).join('\n'))}</textarea>
  <p><button class="pri">Save settings</button></p></form>` : ''}
  <form class="panel" id="pwF"><h2>Change password</h2><div class="f"><div class="w2"><label for="pw1">Current password</label><input id="pw1" type="password" required autocomplete="current-password"></div><div class="w2"><label for="pw2">New password</label><input id="pw2" type="password" minlength="8" required autocomplete="new-password"></div></div><button>Change password</button></form></div>
  <div class="stackp"><div class="panel"><h2>Patient booking link</h2><p>Share this on WhatsApp or print the QR poster for your waiting room. Patients take a token and see their turn live.</p>
  <p><a href="${esc(link)}" target="_blank" rel="noopener" style="overflow-wrap:anywhere">${esc(link)}</a></p><div class="row"><a class="btn pri" href="#poster">QR poster</a>${waBtn(c.phone, `Get your token for ${c.name} from home: ${link}`, 'Share on WhatsApp', 'wa')}</div></div>
  ${doc ? `<div class="panel"><h2>Staff logins</h2><p class="m">Receptionists can run the queue and follow-ups, but cannot change settings or export data.</p>
  ${staff.filter(s => s.role === 'staff' && s.active).map(s => `<div class="row between hist"><span><b>${esc(s.name)}</b> · ${esc(s.email)}</span><button class="sm danger" data-a="staff-rm" data-id="${s.id}">Remove</button></div>`).join('')}
  <form id="staffF"><div class="f"><div class="w2"><label for="st-n">Name</label><input id="st-n" required maxlength="100"></div><div class="w2"><label for="st-e">Email</label><input id="st-e" type="email" required></div><div class="w2"><label for="st-p">Password (8+)</label><input id="st-p" type="password" minlength="8" required autocomplete="new-password"></div></div><button>Add staff login</button></form></div>
  <div class="panel"><h2>Your data</h2><p class="m">Download everything any time. Patient data belongs to your clinic.</p><div class="row"><a class="btn" href="/api/export/patients.csv">Patients CSV</a><a class="btn" href="/api/export/visits.csv">Visits CSV</a></div>
  <details style="margin-top:16px"><summary class="danger" style="cursor:pointer">Delete clinic account</summary><form id="delF"><p class="m">This permanently deletes the clinic, all patients, visits and staff logins. Download your data first.</p><label for="del-p">Your password</label><input id="del-p" type="password" required><p><button class="danger">Delete everything</button></p></form></details></div>` : ''}</div></div>`;
}
function vPoster(v) {
  const c = ME.clinic, link = `${ORIGIN}/c/${c.slug}`;
  let svg = '';
  try { const qr = window.qrcode(0, 'M'); qr.addData(link); qr.make(); svg = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true }); } catch { svg = '<p>QR could not be drawn.</p>'; }
  v.innerHTML = `<div class="poster"><h1 style="font-size:clamp(32px,6vw,56px)">${esc(c.name)}</h1><p style="font-size:22px">Scan to get your token.<br>Wait at home, come when your turn is near.</p>${svg}<p style="font-size:18px">${esc(link)}</p>
  <p class="np"><button class="pri" data-a="print">Print poster</button> <a class="btn" href="#settings">Back</a></p></div>`;
}

// ---------- events ----------
document.addEventListener('click', async e => {
  const remind = e.target.closest('[data-remind]');
  if (remind) { api('POST', `/api/followups/${remind.dataset.remind}/reminded`).catch(fail); return; }
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, id = b.dataset.id;
  try {
    if (a === 'next') { b.disabled = true; const r = await api('POST', '/api/queue/next', {}); if (r.none) toast('No one is waiting'); Q = { ...r.queue, stats: r.stats }; if (route().name === 'consult') render(); else drawQueue(); }
    else if (['up', 'skip', 'cancel', 'call'].includes(a)) {
      if (a === 'cancel' && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to remove'; return; }
      const r = await api('POST', `/api/visits/${id}/${a}`, {}); Q = { ...r.queue, stats: r.stats };
      if (a === 'skip') { toast(`Token ${r.visit.token} moved back in line`); cx = null; }
      if (route().name === 'queue') drawQueue(); else render();
    }
    else if (a === 'addmed') { const favs = ME.clinic.meds.length ? ME.clinic.meds : DEFAULT_MEDS; const i = Number(b.dataset.i); cx.meds.push(i >= 0 ? { ...favs[i] } : { n: '', d: '1-0-1', y: 5, note: '' }); drawMeds(); scheduleDraft(); if (i < 0) $('#mn' + (cx.meds.length - 1))?.focus(); }
    else if (a === 'delmed') { cx.meds.splice(Number(b.dataset.i), 1); drawMeds(); scheduleDraft(); }
    else if (a === 'repeat') { cx.meds.push(...cx.history[0].meds.map(m => ({ ...m }))); drawMeds(); scheduleDraft(); toast('Medicines copied from last visit'); }
    else if (a === 'finish' || a === 'finish1') { b.disabled = true; try { await finish(a === 'finish'); } finally { b.disabled = false; } }
    else if (a === 'enqueue') { const r = await api('POST', '/api/visits', { patient_id: Number(id) }); toast(`Token ${r.visit.token} given`); go('queue'); }
    else if (a === 'fu-tab') go('followups/' + b.dataset.f);
    else if (a === 'fu-dismiss' || a === 'fu-reopen') { await api('POST', `/api/followups/${id}/${a.slice(3)}`); render(); }
    else if (a === 'rep') go('reports/' + b.dataset.d);
    else if (a === 'staff-rm') { await api('DELETE', `/api/staff/${id}`); toast('Staff login removed'); render(); }
    else if (a === 'print') window.print();
  } catch (err) { fail(err); b.disabled = false; }
});

let searchT;
document.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'psearch') { clearTimeout(searchT); searchT = setTimeout(() => searchPatients(el.value).catch(fail), 250); return; }
  if (el.id === 'wp') { lookupPhone(el.value); return; }
  if (el.id === 'wn') { $('#wpid').value = ''; $('#wmatch').textContent = ''; return; }
  if (!cx) return;
  if (el.dataset.vit) cx.vitals[el.dataset.vit] = el.value;
  else if (el.dataset.cx) cx[el.dataset.cx] = el.value;
  else if (el.dataset.med != null) cx.meds[Number(el.dataset.med)][el.dataset.k] = el.value;
  else return;
  scheduleDraft();
});
document.addEventListener('change', e => { if (e.target.tagName === 'SELECT') e.target.dispatchEvent(new Event('input', { bubbles: true })); });

let lookT;
function lookupPhone(val) {
  clearTimeout(lookT);
  const digits = val.replace(/\D/g, '');
  if (digits.length < 10) { $('#wpid').value = ''; $('#wmatch').textContent = ''; return; }
  lookT = setTimeout(async () => {
    try {
      const d = await api('GET', '/api/patients?q=' + encodeURIComponent(digits));
      const m = d.patients.filter(p => p.phone.endsWith(digits.slice(-10)));
      const el = $('#wmatch'); if (!el) return;
      if (!m.length) { el.textContent = 'New patient'; $('#wpid').value = ''; return; }
      el.innerHTML = 'Returning: ' + m.slice(0, 4).map(p => `<button type="button" class="sm" data-pick="${p.id}">${esc(p.name)}${p.age != null ? ', ' + esc(p.age) : ''}</button>`).join(' ');
      el.querySelectorAll('[data-pick]').forEach(bt => bt.addEventListener('click', () => {
        const p = m.find(x => String(x.id) === bt.dataset.pick);
        $('#wn').value = p.name; $('#wa').value = p.age ?? ''; $('#ws').value = p.sex || ''; $('#wpid').value = p.id;
        el.textContent = `Returning patient: ${p.name}${p.chronic ? ' · ' + p.chronic : ''}`;
      }));
    } catch { /* ignore */ }
  }, 300);
}

document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, btn = f.querySelector('button:not([type=button])');
  if (btn) btn.disabled = true;
  try {
    if (f.id === 'loginF') { await api('POST', '/api/login', { email: $('#le').value, password: $('#lp').value }); ME = null; go('queue'); }
    else if (f.id === 'signupF') {
      await api('POST', '/api/signup', { clinic_name: $('#sc').value, doctor_name: $('#sd').value, qualification: $('#sq').value, reg_no: $('#sr').value, phone: $('#sph').value, email: $('#se').value, password: $('#sp').value });
      ME = null; toast('Clinic created. Welcome!'); go('queue');
    }
    else if (f.id === 'walkF') {
      const pid = $('#wpid').value;
      const r = await api('POST', '/api/visits', { patient_id: pid ? Number(pid) : undefined, name: $('#wn').value, phone: $('#wp').value, age: $('#wa').value, sex: $('#ws').value, complaint: $('#wc').value });
      Q = { ...r.queue, stats: Q.stats }; f.reset(); $('#wpid').value = ''; $('#wmatch').innerHTML = r.visit.patient.phone ? `Token <b>${esc(r.visit.token)}</b> given. ${waBtn(r.visit.patient.phone, tokenMsg(r.visit), 'Send token on WhatsApp')}` : `Token <b>${esc(r.visit.token)}</b> given.`;
      drawQueue(); $('#wp').focus();
    }
    else if (f.id === 'patF') {
      await api('PUT', `/api/patients/${f.dataset.id}`, { name: $('#pn').value, phone: $('#pp').value, age: $('#pa').value, sex: $('#ps').value, chronic: $('#pc').value, allergies: $('#pal').value });
      toast('Patient saved'); render();
    }
    else if (f.id === 'clinicF') {
      const meds = $('#s-meds').value.split('\n').map(l => l.split('|').map(x => x.trim())).filter(p => p[0]).map(([n, d = '', y = '5', note = '']) => ({ n, d, y: Number(y) || 5, note }));
      const r = await api('PUT', '/api/clinic', { name: $('#s-name').value, doctor_name: $('#s-doc').value, qualification: $('#s-q').value, reg_no: $('#s-reg').value, address: $('#s-addr').value, phone: $('#s-ph').value, timings: $('#s-tim').value, fee: $('#s-fee').value, avg_consult: $('#s-avg').value, tz: $('#s-tz').value, booking_open: $('#s-book').checked, meds });
      ME.clinic = r.clinic; toast('Settings saved'); render();
    }
    else if (f.id === 'pwF') { await api('POST', '/api/password', { current: $('#pw1').value, next: $('#pw2').value }); f.reset(); toast('Password changed'); }
    else if (f.id === 'staffF') { await api('POST', '/api/staff', { name: $('#st-n').value, email: $('#st-e').value, password: $('#st-p').value }); toast('Staff login added'); render(); }
    else if (f.id === 'delF') { await api('POST', '/api/clinic/delete', { password: $('#del-p').value }); ME = null; location.href = '/'; }
  } catch (err) {
    const box = $('#aerr'); if (box && (f.id === 'loginF' || f.id === 'signupF')) box.innerHTML = `<div class="err" role="alert">${esc(err.message)}</div>`; else fail(err);
  } finally { if (btn) btn.disabled = false; }
});

$('#logout').addEventListener('click', async () => { try { await api('POST', '/api/logout'); } catch { /* ignore */ } ME = null; Q = null; lastDone = null; go('login'); });
render();
})();
