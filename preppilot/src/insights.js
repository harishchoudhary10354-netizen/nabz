'use strict';
// Read-side calculations for the dashboard, career page and recommendations.
const { json } = require('./util');
const { review } = require('./resume');

const DIMS = ['technical', 'communication', 'confidence', 'clarity'];
const avg = xs => xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;

function load(db, userId) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  const roles = db.prepare('SELECT id, title, skills FROM job_roles WHERE active = 1 ORDER BY title').all()
    .map(r => ({ ...r, skills: json(r.skills, []) }));
  const interviews = db.prepare(`SELECT id, role_id, role_title, mode, status, started_at, completed_at, duration_sec, score, scores, time_limit_sec,
      (SELECT COUNT(*) FROM answers a WHERE a.interview_id = i.id) total,
      (SELECT COUNT(*) FROM answers a WHERE a.interview_id = i.id AND a.answered_at IS NOT NULL) done
    FROM interviews i WHERE user_id = ? AND status != 'abandoned' ORDER BY started_at DESC`).all(userId)
    .map(i => ({ ...i, scores: json(i.scores, {}) }));
  const resume = db.prepare('SELECT id, filename, size, skills, text, sections, uploaded_at FROM resumes WHERE user_id = ? ORDER BY id DESC LIMIT 1').get(userId);
  if (resume) { resume.skills = json(resume.skills, []); resume.sections = json(resume.sections, {}); }
  return { user, roles, interviews, resume, completed: interviews.filter(i => i.status === 'completed') };
}

function skillMatch(role, resume) {
  if (!role || !resume) return { match: null, have: [], missing: role ? role.skills : [] };
  const have = role.skills.filter(s => resume.skills.includes(s));
  return { match: Math.round(have.length / Math.max(1, role.skills.length) * 100), have, missing: role.skills.filter(s => !have.includes(s)) };
}

// Readiness blends recent interview scores for the role (70%) with resume skill match (30%).
function readiness(role, completed, resume) {
  const recent = completed.filter(i => i.role_id === role.id).slice(0, 3).map(i => i.score);
  const { match } = skillMatch(role, resume);
  const interview = avg(recent);
  if (interview == null && match == null) return null;
  if (interview == null) return Math.round(match * 0.6);
  if (match == null) return Math.round(interview * 0.85);
  return Math.round(interview * 0.7 + match * 0.3);
}

function dimensionAverages(completed) {
  const last = completed.slice(0, 5);
  return Object.fromEntries(DIMS.map(d => [d, avg(last.map(i => i.scores[d]).filter(n => n != null))]));
}

function dashboard(db, userId) {
  const { user, roles, interviews, resume, completed } = load(db, userId);
  const now = Date.now(), week = now - 7 * 864e5, month = now - 30 * 864e5, prevMonth = now - 60 * 864e5;
  const thisMonth = avg(completed.filter(i => i.completed_at >= month).map(i => i.score));
  const lastMonth = avg(completed.filter(i => i.completed_at >= prevMonth && i.completed_at < month).map(i => i.score));
  const practiceSec = completed.reduce((n, i) => n + (i.duration_sec || 0), 0);
  const weekSec = completed.filter(i => i.completed_at >= week).reduce((n, i) => n + (i.duration_sec || 0), 0);
  const target = roles.find(r => r.id === user.target_role_id) || null;
  const inProgress = interviews.find(i => i.status === 'in_progress' && now < i.started_at + i.time_limit_sec * 1000 + 6 * 3600e3) || null;
  return {
    stats: {
      averageScore: avg(completed.slice(0, 10).map(i => i.score)),
      scoreChange: thisMonth != null && lastMonth != null ? thisMonth - lastMonth : null,
      interviews: completed.length,
      interviewsThisWeek: completed.filter(i => i.completed_at >= week).length,
      practiceSec, practiceWeekSec: weekSec,
      readiness: target ? readiness(target, completed, resume) : null,
      targetRole: target?.title || null,
    },
    skills: dimensionAverages(completed),
    inProgress: inProgress && { id: inProgress.id, role_title: inProgress.role_title, mode: inProgress.mode, total: inProgress.total, done: inProgress.done },
    recent: interviews.filter(i => i.status !== 'in_progress').slice(0, 5).map(i => ({ id: i.id, role_title: i.role_title, mode: i.mode, status: i.status, date: i.completed_at || i.started_at, score: i.score })),
    hasResume: !!resume,
  };
}

function career(db, userId) {
  const { user, roles, resume, completed } = load(db, userId);
  const byRole = roles.map(r => ({ id: r.id, title: r.title, readiness: readiness(r, completed, resume), interviews: completed.filter(i => i.role_id === r.id).length, target: r.id === user.target_role_id }))
    .sort((a, b) => (b.target - a.target) || ((b.readiness ?? -1) - (a.readiness ?? -1)));
  const target = roles.find(r => r.id === user.target_role_id) || null;
  const sm = skillMatch(target, resume);
  return {
    targetRole: target?.title || null,
    roles: byRole,
    skillMatch: sm.match, haveSkills: sm.have, missingSkills: sm.missing,
    hasResume: !!resume,
    progress: completed.slice(0, 10).reverse().map(i => ({ id: i.id, date: i.completed_at, score: i.score, role: i.role_title })),
    dimensions: dimensionAverages(completed),
  };
}

const DIM_ADVICE = {
  technical: ['Deepen your technical answers', 'Explain how things work, not just what they are. For each concept, add one trade-off or edge case.'],
  communication: ['Structure your answers', 'Use STAR for stories and “point, reason, example” for technical questions. Aim for 4–6 sentences.'],
  confidence: ['Answer with more confidence', 'Replace “I think / maybe” with direct statements, and pause instead of using filler words.'],
  clarity: ['Make answers easier to follow', 'Use shorter sentences and lead with your main point before the details.'],
};

function recommendations(db, userId) {
  const { user, roles, interviews, resume, completed } = load(db, userId);
  const done = new Set(db.prepare('SELECT rec_key FROM completed_recommendations WHERE user_id = ?').all(userId).map(r => r.rec_key));
  const target = roles.find(r => r.id === user.target_role_id) || null;
  const recs = [];
  const add = (key, tag, title, body, action) => recs.push({ key, tag, title, body, action, done: done.has(key) });

  if (!completed.length) add('start:first-interview', 'GET STARTED', 'Take your first mock interview', 'A first interview gives you a baseline score and unlocks personalised advice.', { label: 'Start interview', href: '/interview/interview-config.html' });
  const dims = dimensionAverages(completed);
  const ranked = DIMS.filter(d => dims[d] != null).sort((a, b) => dims[a] - dims[b]);
  for (const d of ranked.slice(0, 2)) if (dims[d] < 80) add(`dim:${d}`, 'HIGH IMPACT', DIM_ADVICE[d][0], `${DIM_ADVICE[d][1]} Your recent ${d} score is ${dims[d]}%.`, { label: 'Practice', href: '/interview/interview-config.html' });

  const weakQs = db.prepare(`SELECT a.topic, AVG(a.score) s, COUNT(*) n FROM answers a JOIN interviews i ON i.id = a.interview_id
    WHERE i.user_id = ? AND i.status = 'completed' AND a.category = 'technical' AND a.topic != '' GROUP BY a.topic HAVING s < 65 ORDER BY s LIMIT 2`).all(userId);
  for (const t of weakQs) add(`topic:${t.topic}`, 'SKILL', `Review ${t.topic}`, `Your ${t.topic} answers average ${Math.round(t.s)}/100. Revise the basics and practise explaining them out loud.`, null);

  if (!resume) add('resume:upload', 'PROFILE', 'Upload your resume', 'We use it to find skill gaps for your target role and tailor your recommendations.', { label: 'Upload', href: '/resume/resume-upload.html' });
  else {
    const failing = review(resume.text, resume.sections).checks.filter(c => !c.ok);
    if (failing.length) add(`resume:fix:${failing.map(c => c.label).join('|').slice(0, 80)}`, 'PROFILE', 'Improve your resume', `Missing: ${failing.map(c => c.label.toLowerCase()).join('; ')}.`, { label: 'Update resume', href: '/resume/resume-upload.html' });
  }
  if (target && resume) {
    for (const s of skillMatch(target, resume).missing.slice(0, 3)) add(`skill:${s}`, 'SKILL', `Learn ${s}`, `${s} is expected for ${target.title} roles but isn't on your resume. Build a small project that uses it, then add it.`, null);
  }
  if (!target) add('profile:target', 'PROFILE', 'Choose a target role', 'Setting a target role lets us measure your readiness and pick the right questions.', { label: 'Edit profile', href: '/profile.html' });
  const last = interviews[0];
  if (completed.length && (!last || Date.now() - last.started_at > 7 * 864e5)) add('practice:weekly', 'HABIT', 'Keep a weekly rhythm', 'You haven’t practised in over a week. One short interview a week keeps your answers sharp.', { label: 'Practice now', href: '/interview/interview-config.html' });
  return recs.sort((a, b) => a.done - b.done);
}

module.exports = { dashboard, career, recommendations, skillMatch, load };
