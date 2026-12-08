import { api, qs, esc, icon, fmtClock, toast, confirmDialog, param, cap } from '../app.js';

const id = Number(param('id'));
const isVideo = !!qs('#video');
let iv, current, qStart = Date.now(), usedSpeech = false, deadline, finishing = false;
let stream = null, camOn = true, listening = false, recog = null, audioCtx = null;
const draftKey = pos => `pp-draft-${id}-${pos}`;

// ---------- question flow ----------
function show() {
  const total = iv.questions.length;
  current = iv.questions.find(q => !q.answered);
  if (!current) return finish();
  const n = current.position;
  qs('#dots').innerHTML = iv.questions.map(q => `<i class="${q.answered ? 'done' : q.position === n ? 'current' : ''}"></i>`).join('');
  qs('#qNum').textContent = `Question ${n} of ${total}`;
  qs('#qMeta').textContent = `${cap(current.category)}${current.topic ? ` · ${current.topic}` : ''}`;
  qs('#qText').textContent = current.text;
  qs('#answer').value = localStorage.getItem(draftKey(n)) || '';
  qs('#interim').textContent = '';
  qs('#nextBtn').textContent = n === total ? 'Save & finish' : 'Save & next';
  qStart = Date.now(); usedSpeech = false;
  qs('#answer').focus({ preventScroll: true });
}

async function save(skipped) {
  stopListening();
  const answer = qs('#answer').value.trim();
  if (!skipped && !answer) { toast('Answer the question, or choose Skip', 'error'); return false; }
  const durationSec = usedSpeech ? Math.min(3600, Math.round((Date.now() - qStart) / 1000)) : 0;
  await api('PUT', `/api/interviews/${id}/answers/${current.position}`, skipped ? { skipped: true } : { answer, durationSec });
  localStorage.removeItem(draftKey(current.position));
  current.answered = true;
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
  try { if (saveCurrent && current && qs('#answer').value.trim()) await save(false); } catch { /* still finish */ }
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
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
function setMic(on) {
  const b = qs('#micBtn');
  b.classList.toggle('on', on);
  b.innerHTML = icon(on ? 'micOff' : 'mic');
  b.setAttribute('aria-label', on ? 'Stop answering' : 'Start answering');
  qs('#micStatus').textContent = on ? 'Listening… press again when you finish' : SR ? 'Press the microphone to answer' : 'Type your answer below';
}
function startListening() {
  if (!SR) return;
  recog = new SR();
  recog.lang = /^en/i.test(navigator.language) ? navigator.language : 'en-US';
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
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { listening = false; toast('Microphone access was blocked. Allow it in your browser settings, or type your answer.', 'error'); }
    else if (e.error === 'network') { listening = false; toast('Speech recognition needs an internet connection. You can type instead.', 'error'); }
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
    qs('#roleBadge').textContent = `${iv.roleTitle} · ${cap(iv.difficulty)}`;
    deadline = Date.now() + (iv.timeLimitSec * 1000 - (iv.serverNow - iv.startedAt));
    setMic(false);
    if (!SR) { qs('#micBtn').disabled = true; qs('#micHint').textContent = 'Live transcription needs Chrome or Edge. Type your answer instead.'; }
    show();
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
    window.addEventListener('pagehide', stopMedia);
  }
} catch (e) {
  document.body.innerHTML = `<main class="center-screen"><div class="process-card card"><h1>Can’t open this interview</h1><p class="muted mt-sm">${esc(e.message)}</p><p class="mt"><a class="btn" href="/interview/interview-config.html">Start a new interview</a></p></div></main>`;
}
