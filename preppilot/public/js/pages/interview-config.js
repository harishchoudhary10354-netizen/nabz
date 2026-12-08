import { api, initApp, qs, qsa, icon, fillSelect, showError, busy, cap, esc, fail, param } from '../app.js';

try {
  const user = await initApp();
  qsa('[data-icon]').forEach(el => { el.innerHTML = icon(el.dataset.icon); });
  const [opts, res] = await Promise.all([api('GET', '/api/options'), api('GET', '/api/resume')]);
  const roleParam = Number(param('role'));
  fillSelect(qs('#roleId'), opts.roles, { value: opts.roles.some(r => r.id === roleParam) ? roleParam : user.targetRoleId ?? opts.roles[0]?.id });
  fillSelect(qs('#experience'), opts.experience, { value: user.experience });
  qs('#difficulty').innerHTML = opts.difficulty.map(d => `<option value="${d}" ${d === user.difficulty ? 'selected' : ''}>${cap(d)}</option>`).join('');
  qs('#aiBadge').textContent = opts.ai ? 'Written by Claude' : 'Personalised';

  // Resume toggle
  const resume = res.resume;
  if (resume) {
    qs('#useResume').checked = true;
    qs('#resumeHint').textContent = `Using ${resume.filename}: questions about your projects and experience`;
  } else {
    qs('#useResume').disabled = true;
    qs('#resumeHint').innerHTML = `<a href="/resume/resume-upload.html">Upload your resume</a> to get questions about your own projects`;
  }
  if (!('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)) {
    qs('#resumeNotice').innerHTML = `<div class="callout" style="margin-bottom:20px"><b>Live transcription isn’t available in this browser</b>You can still practise by typing your answers. For spoken answers, use ${esc('Chrome or Edge')}.</div>`;
  }
  if (!('speechSynthesis' in window)) { qs('#readAloud').checked = false; qs('#readAloud').disabled = true; }
  else qs('#readAloud').checked = localStorage.getItem('pp-voice') !== 'off';

  // Job description
  const jd = qs('#jobDescription');
  const savedJd = localStorage.getItem('pp-jd') || '';
  if (savedJd) { jd.value = savedJd; qs('#useJd').checked = true; }
  const syncJd = () => { qs('#jdField').classList.toggle('hidden', !qs('#useJd').checked); qs('#jdCount').textContent = `${jd.value.length} / 8000`; };
  qs('#useJd').onchange = () => { syncJd(); if (qs('#useJd').checked) jd.focus(); };
  jd.oninput = syncJd;
  syncJd();

  // Practice type and topics
  const topicsFor = () => opts.roles.find(r => r.id === Number(qs('#roleId').value))?.topics.filter(t => t.questions >= 2) || [];
  const fillTopics = (want = qs('#focus').value) => {
    const ts = topicsFor();
    qs('#focus').innerHTML = ts.map(t => `<option value="${esc(t.topic)}" ${t.topic === want ? 'selected' : ''}>${esc(t.topic)} (${t.questions} questions)</option>`).join('') || '<option value="">No topics yet</option>';
  };
  const kind = () => qs('input[name="kind"]:checked').value;
  const sync = () => {
    const drill = kind() === 'drill';
    qsa('.drill-only').forEach(el => el.classList.toggle('hidden', !drill));
    qsa('.full-only').forEach(el => el.classList.toggle('hidden', drill));
    qs('.step-n').textContent = drill ? '4.' : '5.';
    const avail = topicsFor().find(t => t.topic === qs('#focus').value)?.questions ?? 99;
    const n = drill ? Math.min(Number(qs('#count').value), avail) : Number(qs('#count').value);
    const per = qs('#followups').checked ? 3.5 : 2.5;
    qs('#duration').textContent = `${Math.round(n * per)} minutes · ${n} questions${drill ? ` on ${qs('#focus').value || 'one topic'}` : ''}`;
  };
  qsa('input[name="kind"]').forEach(r => { r.onchange = () => { if (kind() === 'drill' && Number(qs('#count').value) > 5) qs('#count').value = '5'; sync(); }; });
  qs('#roleId').onchange = () => { fillTopics(); sync(); };
  ['#count', '#focus', '#followups'].forEach(s => { qs(s).onchange = sync; });
  fillTopics(param('focus'));
  if (param('focus') && topicsFor().some(t => t.topic === param('focus'))) { qs('input[value="drill"]').checked = true; qs('#count').value = '5'; }
  if (param('personalise')) qs('#useJd').closest('.toggle').scrollIntoView({ block: 'center' });
  sync();

  qs('#form').addEventListener('submit', async e => {
    e.preventDefault();
    qs('#error').classList.add('hidden');
    const drill = kind() === 'drill';
    const body = {
      mode: qs('input[name="mode"]:checked').value,
      roleId: Number(qs('#roleId').value), experience: qs('#experience').value, difficulty: qs('#difficulty').value,
      count: Number(qs('#count').value), followups: qs('#followups').checked,
      ...(drill ? { focus: qs('#focus').value } : { useResume: qs('#useResume').checked, jobDescription: qs('#useJd').checked ? jd.value.trim() : '' }),
    };
    localStorage.setItem('pp-voice', qs('#readAloud').checked ? 'on' : 'off');
    if (qs('#useJd').checked) localStorage.setItem('pp-jd', jd.value); else localStorage.removeItem('pp-jd');
    const btn = e.submitter || qs('#form button.lg');
    btn.dataset.busy = !drill && (body.useResume || body.jobDescription) ? 'Writing your questions…' : 'Preparing questions…';
    try {
      const { interview } = await busy(btn, () => api('POST', '/api/interviews', body));
      location.href = `/interview/${interview.mode === 'voice' ? 'voice-interview' : 'interview-room'}.html?id=${interview.id}`;
    } catch (err) { showError(qs('#error'), err); }
  });
} catch (e) { fail(e); }
