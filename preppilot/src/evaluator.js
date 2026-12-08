'use strict';
// Scores a finished interview.
// With ANTHROPIC_API_KEY set, Claude reviews every answer. Without it (or if the call fails),
// a built-in rule-based scorer runs instead, so the app always works offline.

const DIMENSIONS = ['technical', 'communication', 'confidence', 'clarity'];
const FILLERS = ['um', 'uh', 'erm', 'like', 'you know', 'basically', 'actually', 'literally', 'kind of', 'sort of', 'i mean'];
const HEDGES = ['i think', 'maybe', 'probably', 'not sure', 'i guess', 'perhaps', "i don't know", 'kind of', 'sort of'];
const STAR = { situation: /\b(when|while|during|at my|in my|situation|context|project)\b/i, task: /\b(had to|needed to|goal|task|responsib|asked to)\b/i,
  action: /\b(i (built|created|wrote|designed|led|decided|organi[sz]ed|implemented|talked|set up|fixed|changed|started|used))\b/i, result: /\b(result|outcome|as a result|reduced|increased|improved|saved|launched|delivered|%|percent)\b/i };

const clamp = (n, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(n)));
const words = s => (String(s).toLowerCase().match(/[a-z0-9'+#./-]+/g) || []);
const countPhrase = (text, p) => (text.match(new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g')) || []).length;

function speechMetrics(text, durationSec) {
  const lower = ` ${String(text).toLowerCase()} `;
  const w = words(text).length;
  const fillers = FILLERS.reduce((n, f) => n + countPhrase(lower, f), 0);
  const hedges = HEDGES.reduce((n, f) => n + countPhrase(lower, f), 0);
  const sentences = Math.max(1, (String(text).match(/[.!?]+(\s|$)/g) || []).length);
  const wpm = durationSec >= 10 && w > 0 ? Math.round(w / (durationSec / 60)) : null;
  return { words: w, fillers, hedges, sentences, avgSentence: Math.round(w / sentences), wpm };
}

function heuristicAnswer(a) {
  const text = String(a.answer || '');
  const m = speechMetrics(text, a.duration_sec);
  if (a.skipped || m.words < 3) {
    return { score: 0, scores: { technical: 0, communication: 0, confidence: 0, clarity: 0 }, metrics: m,
      strengths: [], improvements: ['Give an answer, even a short one. Saying how you would approach the problem still earns credit.'],
      tip: 'If you get stuck, say what you do know and how you would find out the rest.' };
  }
  const lower = text.toLowerCase();
  const kws = (a.keywords || []).map(k => k.split('|'));
  const hit = kws.filter(alts => alts.some(k => lower.includes(k.toLowerCase())));
  const missed = kws.filter(alts => !hit.includes(alts)).map(alts => alts[0]);
  const coverage = kws.length ? hit.length / kws.length : 0.5;

  const isBehavioural = a.category === 'behavioural';
  const star = Object.entries(STAR).filter(([, re]) => re.test(text)).map(([k]) => k);
  const hasExample = /\b(for example|for instance|e\.g\.|such as|like when|in my last|in one project)\b/i.test(text);
  const hasNumbers = /\d/.test(text);

  // Length: under 40 words is thin, 70–250 is the sweet spot, very long answers lose focus.
  const lengthScore = m.words < 40 ? m.words / 40 * 60 : m.words <= 250 ? 60 + Math.min(40, (m.words - 40) / 30 * 40) : Math.max(60, 100 - (m.words - 250) / 10);
  const fillerRate = m.fillers / m.words;
  const hedgeRate = m.hedges / m.words;

  const technical = clamp(isBehavioural ? 20 + coverage * 55 + star.length * 6 : 20 + coverage * 70 + (hasExample ? 10 : 0));
  const communication = clamp(lengthScore * 0.7 + (hasExample ? 15 : 0) + (isBehavioural ? star.length * 4 : 15) - fillerRate * 300);
  const pacePenalty = m.wpm == null ? 0 : m.wpm < 90 ? (90 - m.wpm) / 2 : m.wpm > 180 ? (m.wpm - 180) / 2 : 0;
  const confidence = clamp(85 - hedgeRate * 800 - fillerRate * 200 - pacePenalty + (m.words >= 60 ? 10 : 0) - (m.words < 25 ? 25 : 0));
  const clarity = clamp(90 - Math.max(0, m.avgSentence - 25) * 2 - fillerRate * 400 - (m.words < 25 ? 30 : 0) + (hasExample ? 5 : 0));
  const score = clamp(technical * 0.4 + communication * 0.25 + confidence * 0.15 + clarity * 0.2);

  const strengths = [], improvements = [];
  if (coverage >= 0.6) strengths.push(isBehavioural ? 'Covered the points interviewers listen for in this question.' : 'Used the key technical ideas this question is looking for.');
  if (hasExample) strengths.push('Backed up the answer with a concrete example.');
  if (isBehavioural && star.length >= 3) strengths.push('Clear story structure: situation, action and result.');
  if (hasNumbers && isBehavioural) strengths.push('Gave measurable detail.');
  if (fillerRate < 0.02 && m.words >= 40) strengths.push('Few filler words, so the answer sounds confident.');
  if (m.words >= 70 && m.words <= 250) strengths.push('Good length: complete without rambling.');

  if (missed.length && coverage < 0.8) improvements.push(`Also cover: ${missed.slice(0, 3).map(k => `“${k}”`).join(', ')}${missed.length > 3 ? ' and related ideas' : ''}.`);
  if (m.words < 40) improvements.push('Expand the answer: aim for 4–6 sentences.');
  if (m.words > 300) improvements.push('Tighten the answer: lead with the main point and keep it under 2 minutes.');
  if (!hasExample) improvements.push('Add one short real example from a project or job.');
  if (isBehavioural && star.length < 3) improvements.push(`Use the STAR structure; the ${['situation', 'task', 'action', 'result'].filter(s => !star.includes(s)).join(' and ')} part was unclear.`);
  if (fillerRate >= 0.04) improvements.push(`Cut filler words (${m.fillers} found, such as “um” or “basically”).`);
  if (hedgeRate >= 0.02) improvements.push('Sound more certain: replace “I think / maybe” with direct statements.');
  if (m.wpm && m.wpm > 180) improvements.push(`Slow down a little (${m.wpm} words per minute; 120–160 is easiest to follow).`);

  const tip = isBehavioural
    ? 'Structure stories as Situation → Task → Action → Result, and end with what you learned.'
    : 'Define the concept in one sentence, explain how it works, then give a short example or trade-off.';
  return { score, scores: { technical, communication, confidence, clarity }, metrics: m,
    strengths: strengths.slice(0, 3), improvements: improvements.slice(0, 3), tip };
}

function summarise(answers, results) {
  const answered = results.filter((r, i) => !answers[i].skipped && r.metrics.words >= 3);
  const avg = key => answered.length ? clamp(answered.reduce((n, r) => n + r.scores[key], 0) / answered.length) : 0;
  const scores = Object.fromEntries(DIMENSIONS.map(d => [d, avg(d)]));
  // Skipped questions count as zero in the overall score.
  const score = results.length ? clamp(results.reduce((n, r) => n + r.score, 0) / results.length) : 0;
  const totalWords = answered.reduce((n, r) => n + r.metrics.words, 0);
  const totalSec = answers.reduce((n, a) => n + (a.skipped ? 0 : a.duration_sec || 0), 0);
  const metrics = {
    answered: answered.length, skipped: answers.length - answered.length, words: totalWords,
    fillers: answered.reduce((n, r) => n + r.metrics.fillers, 0),
    wpm: totalSec >= 20 ? Math.round(totalWords / (totalSec / 60)) : null,
  };
  const best = [...DIMENSIONS].sort((a, b) => scores[b] - scores[a]);
  const label = d => ({ technical: 'technical depth', communication: 'communication', confidence: 'confidence', clarity: 'clarity' }[d]);
  const summary = !answered.length ? 'No questions were answered, so there is nothing to score yet. Try again and answer each question, even briefly.'
    : `Your strongest area was ${label(best[0])} (${scores[best[0]]}%). Focus next on ${label(best[3])} (${scores[best[3]]}%).`
      + (metrics.skipped ? ` ${metrics.skipped} question${metrics.skipped > 1 ? 's were' : ' was'} skipped and scored as zero.` : '');
  return { score, scores, metrics, summary };
}

// ---------- checklist of points a strong answer covers ----------
const pretty = k => { const t = k.split('|')[0].trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
function coverage(a) {
  const lower = fullText(a).toLowerCase();
  return (a.keywords || []).map(k => ({ point: pretty(k), hit: !a.skipped && k.split('|').some(x => lower.includes(x.toLowerCase())) }));
}
// The main answer plus the follow-up answer, scored together.
const fullText = a => [a.answer, a.followup_a].filter(Boolean).join(' ');

async function evaluate(interview, answers, { log = console } = {}) {
  const merged = answers.map(a => ({ ...a, answer: fullText(a), duration_sec: (a.duration_sec || 0) + (a.followup_sec || 0) }));
  const heuristic = merged.map(heuristicAnswer);
  let results = heuristic, evaluator = 'rules', aiSummary = null;
  const ai = await require('./ai').evaluateInterview(interview, answers, log);
  if (ai) {
    const byPos = new Map(ai.answers.map(x => [x.position, x]));
    results = answers.map((a, i) => {
      const r = byPos.get(a.position);
      if (!r) return heuristic[i];
      const skipped = a.skipped || heuristic[i].metrics.words < 3;
      return {
        score: skipped ? 0 : clamp(r.score),
        scores: Object.fromEntries(DIMENSIONS.map(d => [d, skipped ? 0 : clamp(r[d])])),
        metrics: heuristic[i].metrics,
        strengths: r.strengths.slice(0, 3), improvements: r.improvements.slice(0, 3), tip: r.tip,
        aiModelAnswer: r.model_answer,
      };
    });
    aiSummary = ai.summary; evaluator = 'claude';
  }
  results = results.map((r, i) => ({ ...r, covered: coverage(answers[i]), modelAnswer: answers[i].model_answer || r.aiModelAnswer || '' }));
  const overall = summarise(merged, results);
  if (aiSummary && overall.metrics.answered) overall.summary = aiSummary;
  return { ...overall, results, evaluator };
}

module.exports = { evaluate, heuristicAnswer, speechMetrics, coverage, DIMENSIONS };
