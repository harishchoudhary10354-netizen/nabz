import { api, initApp, qs, esc, icon, fmtDateTime, emptyState, fail } from '../app.js';

const section = (title, text) => text ? `<h3>${title}</h3><p>${esc(text)}</p>` : '';
try {
  await initApp();
  const { resume: r } = await api('GET', '/api/resume');
  if (!r) {
    qs('#dl').classList.add('hidden');
    qs('#content').innerHTML = `<div class="card">${emptyState({ iconName: 'file', title: 'No resume yet', body: 'Upload your resume to see the skills we find and how well you match your target role.', action: '<a class="btn" href="/resume/resume-upload.html">Upload resume</a>' })}</div>`;
  } else {
    const s = r.sections;
    qs('#sub').textContent = `${r.filename} · uploaded ${fmtDateTime(r.uploadedAt)}`;
    const passed = r.review.checks.filter(c => c.ok).length;
    qs('#content').innerHTML = `<div class="grid main-side">
      <section class="card resume-doc">
        <div class="row"><span class="avatar lg">${esc((s.name || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase())}</span>
          <div><h2>${esc(s.name || 'Name not detected')}</h2><p class="muted">${[s.email, s.phone].filter(Boolean).map(esc).join(' · ') || 'No contact details detected'}</p></div></div>
        ${section('Summary', s.summary)}${section('Experience', s.experience)}${section('Projects', s.projects)}${section('Education', s.education)}${section('Certifications & achievements', s.certifications)}
        ${!s.summary && !s.experience && !s.projects && !s.education ? '<p class="muted mt">We couldn’t detect section headings. Use clear headings like “Experience”, “Projects” and “Education”.</p>' : ''}
      </section>
      <div>
        <section class="card">
          <div class="card-head"><h2>Skills found</h2><span class="badge">${r.skills.length}</span></div>
          ${r.skills.length ? `<div class="tags">${r.skills.map(x => `<span class="tag ${r.haveSkills.includes(x) ? 'have' : ''}">${esc(x)}</span>`).join('')}</div>` : '<p class="muted">No known skills detected. Add a “Skills” section listing your tools and technologies.</p>'}
        </section>
        <section class="card">
          ${r.targetRole ? `<div class="card-head"><div><h2>Match for ${esc(r.targetRole)}</h2><p>Core skills this role expects</p></div><span class="score-pill ${r.match >= 70 ? 'good' : r.match >= 40 ? 'warn' : 'bad'}">${r.match}%</span></div>
            <div class="meter"><i style="width:${r.match}%"></i></div>
            ${r.missingSkills.length ? `<p class="small muted mt">Not on your resume yet:</p><div class="tags mt-sm">${r.missingSkills.map(x => `<span class="tag miss">${esc(x)}</span>`).join('')}</div>` : '<p class="small mt up">You cover every core skill for this role.</p>'}`
            : '<h2>Role match</h2><p class="muted mt-sm">Choose a target role to see how well your resume matches it.</p><a class="btn secondary sm mt" href="/resume/resume-upload.html">Choose role</a>'}
        </section>
        <section class="card">
          <div class="card-head"><h2>Resume checklist</h2><span class="badge ${passed === r.review.checks.length ? 'good' : 'warn'}">${passed}/${r.review.checks.length}</span></div>
          <ul class="checks">${r.review.checks.map(c => `<li class="${c.ok ? '' : 'muted'}">${c.ok ? icon('check') : `${icon('x', 'down')}`}<span>${esc(c.label)}</span></li>`).join('')}</ul>
          <p class="tiny muted mt">${r.review.words} words</p>
        </section>
      </div></div>`;
  }
} catch (e) { fail(e); }
