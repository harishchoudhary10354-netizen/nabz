import { api, initApp, qs, qsa, icon, fillSelect, formData, showError, busy, cap, esc, fail } from '../app.js';

try {
  const user = await initApp();
  qsa('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
  const [opts, res] = await Promise.all([api('GET', '/api/options'), api('GET', '/api/resume')]);
  fillSelect(qs('#roleId'), opts.roles, { value: user.targetRoleId ?? opts.roles[0]?.id });
  fillSelect(qs('#experience'), opts.experience, { value: user.experience });
  qs('#difficulty').innerHTML = opts.difficulty.map(d => `<option value="${d}" ${d === user.difficulty ? 'selected' : ''}>${cap(d)}</option>`).join('');
  if (!res.resume) qs('#resumeNotice').innerHTML = `<div class="callout warn" style="margin-bottom:20px"><b>Tip: add your resume</b>It helps us measure your readiness for the role. <a href="/resume/resume-upload.html">Upload resume</a></div>`;
  if (!('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)) {
    qs('#resumeNotice').insertAdjacentHTML('beforeend', `<div class="callout" style="margin-bottom:20px"><b>Live transcription isn’t available in this browser</b>You can still practise by typing your answers. For spoken answers, use ${esc('Chrome or Edge')}.</div>`);
  }
  const updateDuration = () => { qs('#duration').textContent = `${Math.round(qs('#count').value * 2.5)} minutes · ${qs('#count').value} questions`; };
  qs('#count').onchange = updateDuration;
  updateDuration();

  qs('#form').addEventListener('submit', async e => {
    e.preventDefault();
    qs('#error').classList.add('hidden');
    const f = formData(e.target);
    try {
      const { interview } = await busy(e.submitter, () => api('POST', '/api/interviews', { ...f, roleId: Number(f.roleId), count: Number(f.count) }));
      location.href = `/interview/${interview.mode === 'voice' ? 'voice-interview' : 'interview-room'}.html?id=${interview.id}`;
    } catch (err) { showError(qs('#error'), err); }
  });
} catch (e) { fail(e); }
