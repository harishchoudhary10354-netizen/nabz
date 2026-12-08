import { api, qs, esc, icon, fmtClock, toast, confirmDialog, param, cap, speechSupport, markSpeechBroken, markSpeechLocal, onDeviceSpeech, installOnDeviceSpeech, SPEECH_LANG, SPEECH_HELP } from '../app.js';

const id = Number(param('id'));
const isVideo = !!qs('#video');
let iv, current, phase = 'main', qStart = Date.now(), usedSpeech = false, deadline, finishing = false, firstName = '';
let stream = null, camOn = true, listening = false, recog = null, audioCtx = null, micUsed = false;
const draftKey = pos => `pp-draft-${id}-${pos}${phase === 'followup' ? '-f' : ''}`;
const pending = q => !q.answered || (q.followupQ && !q.followupDone);

// ---------- interviewer voice ----------
// Questions are read aloud with the browser's built-in speech synthesis (nothing is sent anywhere).
const TTS = 'speechSynthesis' in window;
let voiceOn = TTS && localStorage.getItem('pp-voice') !== 'off', speaking = false;
function pickVoice() {
  const vs = speechSynthesis.getVoices().filter(v => /^en(-|_|$)/i.test(v.lang));
  const pref = [/natural|neural/i, /google (uk|us) english/i, /samantha|daniel|serena|aria|jenny|guy/i];
  for (const re of pref) { const v = vs.find(x => re.test(x.name)); if (v) return v; }
  return vs.find(v => v.lang === navigator.language) || vs[0] || null;
}
function setSpeaking(on) {
  speaking = on;
  qs('#speakDot').classList.toggle('on', on);
  qs('#orb')?.classList.toggle('talking', on);
  qs('#speakState').textContent = on ? 'Interviewer is speaking…' : phase === 'followup' ? 'Interviewer asked a follow-up' : 'Interviewer';
}
function say(text, { then } = {}) {
  if (!TTS || !voiceOn) { then?.(); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const v = pickVoice();
  if (v) { u.voice = v; u.lang = v.lang; }
  u.rate = 1; u.pitch = 1;
  u.onstart = () => setSpeaking(true);
  u.onend = () => { setSpeaking(false); then?.(); };
  u.onerror = e => {
    setSpeaking(false);
    // Browsers block speech until the page has been clicked once.
    if (e.error === 'not-allowed') { qs('#speakState').textContent = 'Press Repeat to hear the question'; qs('#repeatBtn').classList.add('pulse'); }
    else if (e.error !== 'interrupted' && e.error !== 'canceled') then?.();
  };
  speechSynthesis.speak(u);
}
function hush() { if (TTS) speechSynthesis.cancel(); setSpeaking(false); }
function setVoiceBtn() {
  const b = qs('#voiceBtn');
  b.innerHTML = `${icon(voiceOn ? 'volume' : 'volumeOff')}<span>${voiceOn ? 'Voice on' : 'Voice off'}</span>`;
  b.setAttribute('aria-pressed', String(voiceOn));
  qs('#repeatBtn').disabled = !voiceOn;
}
// After the question is read, start listening straight away if the candidate has been answering by voice.
const handsFree = () => { if (micUsed && SR && !listening && !finishing) startListening(); };
function ask(prefix = '') {
  const text = phase === 'followup' ? current.followupQ : current.text;
  say(prefix + text, { then: handsFree });
}

// ---------- question flow ----------
function show({ prefix = '' } = {}) {
  const total = iv.questions.length;
  current = iv.questions.find(pending);
  if (!current) return finish();
  phase = current.answered ? 'followup' : 'main';
  const n = current.position;
  qs('#dots').innerHTML = iv.questions.map(q => `<i class="${!pending(q) ? 'done' : q.position === n ? 'current' : ''}"></i>`).join('');
  qs('#qNum').textContent = `Question ${n} of ${total}${phase === 'followup' ? ' · Follow-up' : ''}`;
  const src = { resume: 'From your resume', jd: 'From the job description' }[current.source];
  qs('#qMeta').textContent = [cap(current.category), current.topic, src].filter(Boolean).join(' · ');
  qs('#fuCtx').classList.toggle('hidden', phase !== 'followup');
  qs('#fuCtx').textContent = phase === 'followup' ? `Following up on: ${current.text}` : '';
  qs('#qText').textContent = phase === 'followup' ? current.followupQ : current.text;
  qs('#answer').value = localStorage.getItem(draftKey(n)) || '';
  qs('#interim').textContent = '';
  const last = n === total && phase === 'followup' || n === total && !iv.followups;
  qs('#nextBtn').textContent = last ? 'Save & finish' : 'Save & next';
  qs('#skipBtn').textContent = phase === 'followup' ? 'Skip follow-up' : 'Skip question';
  qStart = Date.now(); usedSpeech = false;
  setSpeaking(false);
  qs('#answer').focus({ preventScroll: true });
  ask(prefix);
}

async function save(skipped) {
  stopListening();
  hush();
  const answer = qs('#answer').value.trim();
  if (!skipped && !answer) { toast('Answer the question, or choose Skip', 'error'); return false; }
  const durationSec = usedSpeech ? Math.min(phase === 'followup' ? 1800 : 3600, Math.round((Date.now() - qStart) / 1000)) : 0;
  const pos = current.position;
  if (phase === 'followup') {
    await api('PUT', `/api/interviews/${id}/answers/${pos}/followup`, skipped ? { skipped: true } : { answer, durationSec });
    localStorage.removeItem(draftKey(pos));
    current.followupDone = true;
    return true;
  }
  if (iv.followups && !skipped) { qs('#speakState').textContent = 'Interviewer is thinking…'; qs('#speakDot').classList.add('thinking'); }
  const r = await api('PUT', `/api/interviews/${id}/answers/${pos}`, skipped ? { skipped: true, final: true } : { answer, durationSec, final: true })
    .finally(() => qs('#speakDot').classList.remove('thinking'));
  localStorage.removeItem(draftKey(pos));
  current.answered = true;
  if (r.followup) { current.followupQ = r.followup; current.followupDone = false; }
  return true;
}

async function next(skipped) {
  const btns = [qs('#nextBtn'), qs('#skipBtn')];
  btns.forEach(b => { b.disabled = true; });
  try { if (await save(skipped)) show(); }
  catch (e) { toast(e.message, 'error'); if (e.status === 409) location.href = `/reports/processing.html?id=${id}`; }
  finally { btns.forEach(b => { b.disabled = false; }); }
}

async function finish({ saveCurrent = false } = {}) {
  if (finishing) return;
  finishing = true;
  hush();
  try {
    if (saveCurrent && current && qs('#answer').value.trim()) {
      stopListening();
      const answer = qs('#answer').value.trim();
      if (phase === 'followup') await api('PUT', `/api/interviews/${id}/answers/${current.position}/followup`, { answer });
      else await api('PUT', `/api/interviews/${id}/answers/${current.position}`, { answer });
    }
  } catch { /* still finish */ }
  stopMedia();
  location.href = `/reports/processing.html?id=${id}`;
}

// ---------- timer ----------
function tick() {
  const left = Math.max(0, Math.round((deadline - Date.now()) / 1000));
  const t = qs('#timer');
  t.innerHTML = `${icon('clock')}${fmtClock(left)}`;
  t.classList.toggle('low', left <= 60);
  if (left === 60) toast('One minute left');
  if (left <= 0) { toast('Time is up. Saving your answers…'); finish({ saveCurrent: true }); return; }
  setTimeout(tick, 1000);
}

// ---------- speech to text ----------
let { SR, reason: srReason, local: srLocal } = speechSupport();
const enableMic = () => {
  qs('#micBtn').disabled = false;
  qs('#micHint').textContent = srLocal ? 'Transcribed on this device. You can also type.' : 'Or type your answer in the box.';
};
// Switch the answer area to typing, explaining why, with a way to get the microphone back.
function speechUnavailable(reason) {
  SR = null; srReason = reason;
  setMic(false);
  qs('#micBtn').disabled = true;
  qs('#answer').focus({ preventScroll: true });
  const action = reason === 'download' ? '<button type="button" class="link-btn" id="srInstall">Download and use the microphone</button>'
    : reason === 'network' ? '<button type="button" class="link-btn" id="srRetry">Try the microphone again</button>' : '';
  qs('#micHint').innerHTML = `${esc(SPEECH_HELP[reason])} ${action}`;
  if (qs('#srRetry')) qs('#srRetry').onclick = () => {
    markSpeechBroken(false);
    ({ SR, reason: srReason, local: srLocal } = speechSupport());
    if (!SR) return speechUnavailable(srReason);
    enableMic();
    startListening();
  };
  if (qs('#srInstall')) qs('#srInstall').onclick = async e => {
    e.currentTarget.disabled = true;
    e.currentTarget.textContent = 'Downloading… this can take a minute';
    if (await installOnDeviceSpeech()) {
      useOnDevice();
      toast('On-device transcription is ready');
      startListening();
    } else speechUnavailable('network');
  };
}
function useOnDevice() {
  markSpeechLocal();
  markSpeechBroken(false);
  ({ SR, reason: srReason, local: srLocal } = speechSupport());
  enableMic();
}
// The online speech service failed: fall back to on-device transcription where the browser has it.
async function serviceFailed() {
  const status = srLocal ? 'unavailable' : await onDeviceSpeech();
  if (status === 'available') {
    useOnDevice();
    toast('Switched to on-device transcription');
    startListening();
    return;
  }
  if (srLocal) markSpeechLocal(false);
  markSpeechBroken();
  speechUnavailable(status === 'downloadable' || status === 'downloading' ? 'download' : 'network');
  if (!qs('#srInstall')) toast('Live transcription isn’t available here. You can type your answer.', 'error');
}

function setMic(on) {
  const b = qs('#micBtn');
  b.classList.toggle('on', on);
  b.innerHTML = icon(on ? 'micOff' : 'mic');
  b.setAttribute('aria-label', on ? 'Stop answering' : 'Start answering');
  qs('#micStatus').textContent = on ? 'Listening… press again when you finish' : SR ? 'Press the microphone to answer' : 'Type your answer below';
}
function startListening() {
  if (!SR) return;
  hush();
  micUsed = true;
  recog = new SR();
  recog.lang = SPEECH_LANG;
  if (srLocal) recog.processLocally = true;
  recog.continuous = true;
  recog.interimResults = true;
  recog.onresult = e => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) {
        const box = qs('#answer');
        const text = r[0].transcript.trim();
        box.value = (box.value.trim() ? `${box.value.trim()} ` : '') + text.charAt(0).toUpperCase() + text.slice(1) + (/[.?!]$/.test(text) ? '' : '.');
        localStorage.setItem(draftKey(current.position), box.value);
        usedSpeech = true;
      } else interim += r[0].transcript;
    }
    qs('#interim').textContent = interim;
  };
  recog.onerror = e => {
    if (e.error === 'not-allowed') { listening = false; toast('Microphone access was blocked. Allow it in your browser’s site settings, or type your answer.', 'error'); }
    else if (e.error === 'audio-capture') { listening = false; toast('No microphone was found. Connect one, or type your answer.', 'error'); }
    else if (e.error === 'network' || e.error === 'service-not-allowed' || e.error === 'language-not-supported') {
      // The speech service can't be used from this browser: stop retrying and try on-device instead.
      listening = false;
      serviceFailed();
    }
  };
  // Chrome stops after a pause; keep going until the user presses stop.
  recog.onend = () => { if (listening) { try { recog.start(); } catch { /* already started */ } } else setMic(false); };
  listening = true;
  try { recog.start(); setMic(true); } catch { listening = false; }
}
function stopListening() {
  listening = false;
  if (recog) { try { recog.stop(); } catch { /* not started */ } }
  qs('#interim').textContent = '';
  setMic(false);
}

// ---------- camera & microphone ----------
async function startMedia() {
  stopMedia();
  const status = msg => { if (qs('#camMsg')) qs('#camMsg').textContent = msg; };
  if (!navigator.mediaDevices?.getUserMedia) { status('Camera is not available in this browser.'); return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: isVideo, audio: true });
    if (isVideo) {
      qs('#video').srcObject = stream;
      qs('#camOverlay').classList.add('hidden');
      qs('#liveBadge').classList.remove('hidden');
    }
    meter(stream);
  } catch (e) {
    status(e.name === 'NotAllowedError' ? 'Camera and microphone access was blocked. Allow access in your browser, then press Retry.' : 'No camera or microphone found. You can still answer by typing.');
  }
}
function stopMedia() {
  if (stream) stream.getTracks().forEach(t => t.stop());
  stream = null;
  if (audioCtx) { audioCtx.close().catch(() => {}); audioCtx = null; }
}
function meter(s) {
  const el = qs('#level');
  if (!el || !s.getAudioTracks().length) return;
  el.innerHTML = '<i></i>'.repeat(isVideo ? 7 : 15);
  const bars = [...el.children];
  try {
    audioCtx = new AudioContext();
    const an = audioCtx.createAnalyser();
    an.fftSize = 64;
    audioCtx.createMediaStreamSource(s).connect(an);
    const data = new Uint8Array(an.frequencyBinCount);
    const draw = () => {
      if (!audioCtx) return;
      an.getByteFrequencyData(data);
      bars.forEach((b, i) => { b.style.height = `${4 + (data[i + 2] / 255) * (isVideo ? 24 : 44)}px`; });
      requestAnimationFrame(draw);
    };
    draw();
  } catch { /* level meter is decorative */ }
}

// ---------- start ----------
try {
  if (!id) throw new Error('No interview selected');
  ({ interview: iv } = await api('GET', `/api/interviews/${id}`));
  if (iv.status !== 'in_progress') { location.replace(iv.status === 'abandoned' ? '/interview/interview-config.html' : `/reports/processing.html?id=${id}`); }
  else if ((iv.mode === 'voice') === isVideo) { location.replace(`/interview/${iv.mode === 'voice' ? 'voice-interview' : 'interview-room'}.html?id=${id}`); }
  else {
    document.title = `${iv.roleTitle} interview · PrepPilot AI`;
    const kind = iv.kind === 'retry' ? 'Retry' : iv.kind === 'drill' ? `Drill · ${iv.focus}` : cap(iv.difficulty);
    qs('#roleBadge').textContent = `${iv.roleTitle} · ${kind}`;
    try { firstName = (await api('GET', '/api/session')).user?.firstName || ''; } catch { /* greeting is optional */ }
    deadline = Date.now() + (iv.timeLimitSec * 1000 - (iv.serverNow - iv.startedAt));
    setMic(false);
    if (!SR) {
      speechUnavailable(srReason);
      // Failed earlier this session: offer on-device transcription straight away if the browser has it.
      if (srReason === 'network') onDeviceSpeech().then(st => { if (st === 'available') useOnDevice(); else if (st === 'downloadable' || st === 'downloading') speechUnavailable('download'); });
    } else if (srLocal) enableMic();
    if (!TTS) { qs('#voiceBtn').disabled = true; qs('#voiceBtn').title = 'This browser cannot read questions aloud'; voiceOn = false; }
    setVoiceBtn();
    qs('#voiceBtn').onclick = () => { voiceOn = !voiceOn; localStorage.setItem('pp-voice', voiceOn ? 'on' : 'off'); setVoiceBtn(); if (!voiceOn) hush(); else ask(); };
    qs('#repeatBtn').onclick = () => { qs('#repeatBtn').classList.remove('pulse'); stopListening(); ask(); };
    const fresh = iv.questions.every(q => !q.answered);
    const greeting = iv.kind === 'retry' ? 'Let’s try this one again. ' : fresh ? `Hi${firstName ? ` ${firstName}` : ''}, thanks for joining. Let’s begin. ` : '';
    show({ prefix: greeting });
    tick();
    startMedia();
    qs('#micBtn').onclick = () => (listening ? stopListening() : startListening());
    qs('#answer').addEventListener('input', e => localStorage.setItem(draftKey(current.position), e.target.value));
    qs('#nextBtn').onclick = () => next(false);
    qs('#skipBtn').onclick = () => next(true);
    qs('#endBtn').onclick = async () => {
      const left = iv.questions.filter(q => !q.answered).length;
      if (await confirmDialog({ title: 'End the interview now?', body: left > 1 || !qs('#answer').value.trim() ? `${left} unanswered question${left === 1 ? '' : 's'} will be scored as skipped.` : 'Your current answer will be saved.', confirm: 'End and get feedback', danger: true })) finish({ saveCurrent: true });
    };
    if (isVideo) {
      qs('#camBtn').onclick = () => {
        const v = stream?.getVideoTracks()[0];
        if (!v) return startMedia();
        camOn = !camOn; v.enabled = camOn;
        qs('#camOverlay').classList.toggle('hidden', camOn);
        qs('#camMsg').textContent = 'Camera is off';
        qs('#camBtn').textContent = camOn ? 'Turn camera off' : 'Turn camera on';
      };
      qs('#retryBtn').onclick = startMedia;
    }
    window.addEventListener('pagehide', () => { hush(); stopMedia(); });
  }
} catch (e) {
  document.body.innerHTML = `<main class="center-screen"><div class="process-card card"><h1>Can’t open this interview</h1><p class="muted mt-sm">${esc(e.message)}</p><p class="mt"><a class="btn" href="/interview/interview-config.html">Start a new interview</a></p></div></main>`;
}
