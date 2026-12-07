'use strict';
const { esc } = require('./util');

const FONT = '<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..125,400..800&display=swap" rel="stylesheet">';
const BASE = `:root{color-scheme:light dark;--bg:light-dark(#fff,#0f1115);--ink:light-dark(#14171f,#eceef2);--mute:light-dark(#5b6170,#a2a8b6);--line:light-dark(#e2e4ea,#2a2e37);--blue:light-dark(#1b44c8,#7d9bff);--red:#e4002b;--board:#111317}
*{box-sizing:border-box;min-width:0}body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.5 Archivo,system-ui,sans-serif}
h1,h2{font-stretch:112%;font-weight:800;letter-spacing:-.02em;line-height:1.05;margin:0 0 8px}
.w{max-width:560px;margin:0 auto;padding:24px 16px 48px}.mute{color:var(--mute)}
label{display:block;font-weight:600;font-size:15px;margin:14px 0 4px}
input{font:inherit;font-size:16px;width:100%;padding:11px 12px;border:1px solid light-dark(#b9bdc8,#3b404b);border-radius:8px;background:var(--bg);color:var(--ink);min-height:48px}
button,.btn{font:inherit;font-weight:700;border:0;border-radius:10px;padding:13px 18px;min-height:48px;cursor:pointer;background:var(--blue);color:#fff;text-decoration:none;display:inline-block}
.ghost{background:transparent;color:var(--ink);border:1px solid var(--line)}
.board{background:var(--board);color:#f3f3f3;border-radius:14px;padding:20px;margin:16px 0}
.tok{font-size:clamp(84px,26vw,140px);font-weight:800;font-stretch:125%;line-height:.9;color:var(--red);font-variant-numeric:tabular-nums}
.err{background:color-mix(in srgb,var(--red) 12%,transparent);border-left:4px solid var(--red);padding:10px 12px;border-radius:6px;margin:12px 0}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.grid div{border:1px solid var(--line);border-radius:10px;padding:12px}.grid b{display:block;font-size:28px;font-stretch:112%}
:focus-visible{outline:3px solid var(--blue);outline-offset:2px}`;

const shell = (title, body, { refresh, extraCss = '' } = {}) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
${refresh ? `<meta http-equiv="refresh" content="${refresh}">` : ''}<title>${esc(title)}</title>${FONT}<style>${BASE}${extraCss}</style></head><body>${body}</body></html>`;

function simple(title, msg) {
  return shell(title, `<main class="w"><h1>${esc(title)}</h1><p class="mute">${esc(msg)}</p><p><a class="btn ghost" href="/">Home</a></p></main>`);
}

function clinic(c, qs, err) {
  const now = qs.serving ? qs.serving.token : '—';
  return shell(`${c.name} · Get a token`, `<main class="w">
  <h1>${esc(c.name)}</h1><p class="mute">${esc(c.doctor_name)}${c.qualification ? ', ' + esc(c.qualification) : ''}<br>${esc(c.timings)}${c.phone ? ` · <a href="tel:+${esc(c.phone)}">+${esc(c.phone)}</a>` : ''}</p>
  <div class="board"><div class="mute" style="color:#a9adb6">Now serving</div><div class="tok">${esc(now)}</div>
  <div>${qs.waiting.length} waiting · about ${qs.newWait} min for a new token</div></div>
  ${err ? `<div class="err" role="alert">${esc(err)}</div>` : ''}
  ${c.booking_open ? `<h2>Get a token</h2><p class="mute">Get your token from home and come when your turn is near.</p>
  <form method="post" action="/c/${esc(c.slug)}/book">
    <label for="n">Patient name</label><input id="n" name="name" required maxlength="100" autocomplete="name">
    <label for="p">Mobile number</label><input id="p" name="phone" required inputmode="tel" maxlength="16" autocomplete="tel" placeholder="10-digit mobile">
    <label for="a">Age</label><input id="a" name="age" inputmode="numeric" maxlength="3">
    <label for="c">Problem (optional)</label><input id="c" name="complaint" maxlength="300">
    <p><button>Get token</button></p>
  </form>` : `<p class="err">Online tokens are closed right now. Please visit the clinic.</p>`}
  <p class="mute" style="font-size:14px">Fee ₹${esc(c.fee)}. For an emergency, call 112 or go to the nearest hospital.</p>
  </main>`, { refresh: 60 });
}

function token(c, v, qs) {
  const i = qs.waiting.findIndex(w => w.id === v.id);
  const now = qs.serving ? qs.serving.token : '—';
  let status;
  if (v.status === 'serving') status = `<h2>It's your turn now</h2><p>Please go in to see ${esc(c.doctor_name)}.</p>`;
  else if (v.status === 'waiting') status = `<div class="grid"><div><span class="mute">Ahead of you</span><b>${i}</b></div><div><span class="mute">Your turn in about</span><b>${qs.waiting[i] ? qs.waiting[i].wait_min : '—'} min</b></div></div>
    <p>${i <= 2 ? '<b>Please reach the clinic now.</b>' : 'Please reach the clinic about 15 minutes before your turn.'}</p>`;
  else if (v.status === 'done') status = `<h2>Visit complete</h2><p class="mute">Get well soon.</p>`;
  else status = `<h2>This token was cancelled</h2><p><a class="btn" href="/c/${esc(c.slug)}">Get a new token</a></p>`;
  return shell(`Token ${v.token} · ${c.name}`, `<main class="w">
  <p class="mute">${esc(c.name)} · ${esc(v.day)}</p>
  <div class="board"><div style="color:#a9adb6">Your token</div><div class="tok">${esc(v.token)}</div><div>Now serving: <b>${esc(now)}</b></div></div>
  ${status}
  <p class="mute" style="font-size:14px">This page updates every 30 seconds. Save or bookmark it to check your turn.</p>
  ${v.status === 'waiting' ? `<form method="post" action="/t/${esc(v.code)}/cancel"><button class="ghost">I can't come, cancel my token</button></form>` : ''}
  </main>`, { refresh: 30 });
}

function rx(c, v, p) {
  const vit = Object.entries(v.vitals || {}).map(([k, x]) => `${{ bp: 'BP', pulse: 'Pulse', sugar: 'Sugar', temp: 'Temp', spo2: 'SpO₂', wt: 'Wt' }[k] || k} ${esc(x)}`).join(' · ');
  const d = new Date(v.day + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const fu = v.followup_date ? new Date(v.followup_date + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
  return shell(`Rx ${p.name} ${v.day}`, `<main class="sheet">
  <header><div><h1>${esc(c.doctor_name)}</h1><div>${esc(c.qualification)}${c.reg_no ? ` · Reg. no. ${esc(c.reg_no)}` : ''}</div></div>
  <div class="r"><b>${esc(c.name)}</b><div>${esc(c.address)}</div>${c.phone ? `<div>+${esc(c.phone)}</div>` : ''}<div>${esc(c.timings)}</div></div></header>
  <section class="pt"><div><b>${esc(p.name)}</b>${p.age != null ? ` · ${esc(p.age)} y` : ''}${p.sex ? ` · ${esc(p.sex)}` : ''}${p.phone ? ` · +${esc(p.phone)}` : ''}</div><div>${esc(d)} · Token ${esc(v.token)}</div></section>
  ${vit ? `<p class="v">${vit}</p>` : ''}
  ${p.allergies ? `<p><b>Allergies:</b> ${esc(p.allergies)}</p>` : ''}
  ${v.complaint && v.complaint !== 'Booked online' ? `<p><b>Complaint:</b> ${esc(v.complaint)}</p>` : ''}
  ${v.diagnosis ? `<p><b>Diagnosis:</b> ${esc(v.diagnosis)}</p>` : ''}
  <div class="rx">℞</div>
  ${v.meds.length ? `<table><thead><tr><th>Medicine</th><th>Dose</th><th>Days</th><th>Instructions</th></tr></thead><tbody>${v.meds.map((m, i) => `<tr><td>${i + 1}. <b>${esc(m.n)}</b></td><td>${esc(m.d)}</td><td>${m.y ?? ''}</td><td>${esc(m.note)}</td></tr>`).join('')}</tbody></table>` : '<p class="mute">No medicines.</p>'}
  ${v.advice ? `<p><b>Advice:</b> ${esc(v.advice).replace(/\n/g, '<br>')}</p>` : ''}
  ${fu ? `<p><b>Next visit:</b> ${esc(fu)}</p>` : ''}
  <footer><div class="sig">Signature</div></footer>
  <p class="np"><button id="print">Print</button> <a class="btn ghost" href="/app#queue">Back to queue</a></p>
  <script src="/print.js"></script></main>`, { extraCss: `body{background:#fff;color:#111;color-scheme:light}.sheet{max-width:760px;margin:0 auto;padding:28px 22px}
header{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;border-bottom:3px solid #1b44c8;padding-bottom:12px;font-size:14px}header h1{font-size:26px;margin:0 0 4px}.r{text-align:right}
.pt{display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:12px 0;border-bottom:1px solid #ddd}.v{color:#444;font-size:15px}
.rx{font-size:40px;color:#1b44c8;font-weight:800;margin:10px 0 0}table{width:100%;border-collapse:collapse;font-size:15px}th,td{text-align:left;padding:7px 6px;border-bottom:1px solid #e4e4e4;vertical-align:top}th{font-size:13px;color:#555}
footer{display:flex;justify-content:flex-end;margin-top:56px}.sig{border-top:1px solid #333;padding-top:4px;width:200px;text-align:center;font-size:13px}
@media print{.np{display:none}.sheet{padding:0}@page{size:A5;margin:12mm}}` });
}

function landing() {
  return shell('Nabz · OPD desk for doctors', `<main class="w" style="max-width:720px">
  <h1 style="font-size:clamp(34px,6vw,52px)">Run your OPD without the crowd.</h1>
  <p style="font-size:19px">Nabz gives your clinic a token queue patients can follow from home, prescriptions printed or sent on WhatsApp in seconds, and reminders that bring diabetes and BP patients back for refills.</p>
  <p><a class="btn" href="/app#signup">Create your clinic account</a> <a class="btn ghost" href="/app#login">Log in</a></p>
  <div class="board"><div style="color:#a9adb6">Now serving</div><div class="tok">14</div><div>6 waiting · patients see their turn on their phone</div></div>
  <h2>What you get</h2>
  <ul><li>Token queue for walk-ins and online bookings, with live wait times</li><li>Fast prescriptions with your favourite medicines, printable on A5</li><li>Follow-up list for chronic patients, with one-tap WhatsApp reminders</li><li>Daily collection by UPI and cash, and exports of all your data</li></ul>
  </main>`);
}

module.exports = { simple, clinic, token, rx, landing };
