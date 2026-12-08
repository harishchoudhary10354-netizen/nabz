import { api, initApp, qs, esc, fmtDate, lineChart, emptyState, fail } from '../app.js';

try {
  await initApp();
  const c = await api('GET', '/api/career');
  qs('#roles').innerHTML = `<div class="meters">${c.roles.map(r => `<div>
      <div class="row-between"><span>${esc(r.title)} ${r.target ? '<span class="badge primary">Target</span>' : ''}</span><b>${r.readiness == null ? '<span class="muted">Not enough data</span>' : `${r.readiness}%`}</b></div>
      <div class="meter"><i style="width:${r.readiness ?? 0}%"></i></div>
      <p class="tiny muted mt-sm">${r.interviews ? `${r.interviews} interview${r.interviews === 1 ? '' : 's'}` : 'No interviews yet'}</p></div>`).join('')}</div>`;

  if (!c.targetRole) {
    qs('#skills').innerHTML = emptyState({ iconName: 'target', title: 'Choose a target role', body: 'We’ll compare your resume with the skills that role expects.', action: '<a class="btn secondary" href="/profile.html">Set target role</a>' });
  } else if (!c.hasResume) {
    qs('#skillsSub').textContent = `For ${c.targetRole}`;
    qs('#skills').innerHTML = emptyState({ iconName: 'file', title: 'Upload your resume', body: 'We need your resume to find skill gaps.', action: '<a class="btn secondary" href="/resume/resume-upload.html">Upload resume</a>' });
  } else {
    qs('#skillsSub').textContent = `${c.targetRole} · ${c.skillMatch}% match`;
    qs('#skills').innerHTML = `${c.missingSkills.length ? `<div class="list">${c.missingSkills.map(s => `<div class="list-item"><div class="grow"><b>${esc(s)}</b><p class="muted small">Expected for ${esc(c.targetRole)}</p></div><span class="badge warn">To learn</span></div>`).join('')}</div>` : '<p class="up">Your resume covers every core skill for this role.</p>'}
      ${c.haveSkills.length ? `<p class="small muted mt">Already on your resume</p><div class="tags mt-sm">${c.haveSkills.map(s => `<span class="tag have">${esc(s)}</span>`).join('')}</div>` : ''}`;
  }
  lineChart(qs('#chart'), c.progress.map(p => ({ value: p.score, label: fmtDate(p.date).replace(/,? \d{4}$/, ''), tip: `${p.role}, ${fmtDate(p.date)}`, href: `/reports/performance-report.html?id=${p.id}` })));
} catch (e) { fail(e); }
