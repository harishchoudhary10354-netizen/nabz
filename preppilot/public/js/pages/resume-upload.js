import { api, initApp, qs, qsa, esc, icon, toast, showError, fillSelect, fmtDateTime, cap, formData, busy, fail, confirmDialog } from '../app.js';

let user;
function renderCurrent(r) {
  const el = qs('#current');
  if (!r) { el.innerHTML = ''; return; }
  const ext = r.filename.split('.').pop().toUpperCase();
  el.innerHTML = `<div class="file-row"><div class="file-icon">${esc(ext)}</div>
      <div class="grow"><b>${esc(r.filename)}</b><p class="muted small">Uploaded ${fmtDateTime(r.uploadedAt)} · ${(r.size / 1024).toFixed(0)} KB · ${r.skills.length} skills found</p></div>
      <a class="btn secondary sm" href="/resume/resume-preview.html">View analysis</a>
      <button class="btn ghost sm" id="removeResume" aria-label="Remove resume">${icon('trash')}</button></div>
    ${r.match != null ? `<div class="callout mt"><b>${r.match}% skill match for ${esc(r.targetRole)}</b>${r.missingSkills.length ? `Missing: ${r.missingSkills.slice(0, 5).map(esc).join(', ')}${r.missingSkills.length > 5 ? '…' : ''}` : 'Your resume covers every core skill for this role.'}</div>` : ''}`;
  qs('#removeResume').onclick = async () => {
    if (!await confirmDialog({ title: 'Remove resume?', body: 'Your resume file and its analysis will be deleted.', confirm: 'Remove', danger: true })) return;
    await api('DELETE', '/api/resume');
    renderCurrent(null);
    toast('Resume removed');
  };
}

async function upload(file) {
  qs('#error').classList.add('hidden');
  if (file.size > 5 * 1024 * 1024) return showError(qs('#error'), new Error('Resume must be 5 MB or smaller'));
  qs('#dropTitle').textContent = `Reading ${file.name}…`;
  qs('#drop').classList.add('drag');
  try {
    const r = await api('POST', '/api/resume', file, { raw: true, headers: { 'Content-Type': 'application/octet-stream', 'X-Filename': encodeURIComponent(file.name) } });
    renderCurrent(r.resume);
    toast(`Resume analysed: ${r.resume.skills.length} skills found`);
  } catch (err) { showError(qs('#error'), err); }
  finally { qs('#dropTitle').textContent = 'Drop a new resume here, or click to browse'; qs('#drop').classList.remove('drag'); qs('#file').value = ''; }
}

try {
  user = await initApp();
  qs('#dropIcon').innerHTML = icon('upload');
  const [opts, res] = await Promise.all([api('GET', '/api/options'), api('GET', '/api/resume')]);
  renderCurrent(res.resume);
  if (res.resume) qs('#dropTitle').textContent = 'Drop a new resume here, or click to browse';
  fillSelect(qs('#targetRoleId'), opts.roles, { value: user.targetRoleId, placeholder: 'Choose a role' });
  fillSelect(qs('#experience'), opts.experience, { value: user.experience });
  let difficulty = user.difficulty;
  const seg = qs('#difficulty');
  seg.innerHTML = opts.difficulty.map(d => `<button type="button" role="radio" data-v="${d}" class="${d === difficulty ? 'active' : ''}" aria-checked="${d === difficulty}">${cap(d)}</button>`).join('');
  seg.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    difficulty = b.dataset.v;
    qsa('button', seg).forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-checked', x === b); });
  };

  qs('#file').addEventListener('change', e => e.target.files[0] && upload(e.target.files[0]));
  const drop = qs('#drop');
  ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('drag'); }));
  drop.addEventListener('drop', e => e.dataTransfer.files[0] && upload(e.dataTransfer.files[0]));

  qs('#prefs').addEventListener('submit', async e => {
    e.preventDefault();
    const f = formData(e.target);
    try {
      const r = await busy(e.submitter, () => api('PUT', '/api/me', { firstName: user.firstName, lastName: user.lastName, email: user.email, targetRoleId: f.targetRoleId || null, experience: f.experience, difficulty }));
      user = r.user;
      const latest = await api('GET', '/api/resume');
      renderCurrent(latest.resume);
      toast('Preferences saved');
    } catch (err) { toast(err.message, 'error'); }
  });
} catch (e) { fail(e); }
