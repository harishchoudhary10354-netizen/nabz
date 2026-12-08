'use strict';
// Built-in rules for follow-up questions and for tailoring questions to a resume or job description.
// Used when Claude isn't configured (or doesn't answer in time).
const { extractSkills } = require('./catalog');
const { speechMetrics } = require('./evaluator');

const RESULT = /\b(result|outcome|as a result|so that|reduced|increased|improved|saved|launched|delivered|shipped|%|percent|users|customers)\b/i;
const ACTION = /\b(i (built|created|wrote|designed|led|decided|organi[sz]ed|implemented|talked|set up|fixed|changed|started|used|added|measured|found))\b/i;
const EXAMPLE = /\b(for example|for instance|e\.g\.|such as|in my (last|previous)|in one project|when i|at my)\b/i;

// Returns one follow-up question, or '' when the answer has no obvious gap.
function ruleFollowup({ category, keywords = [], answer }) {
  const text = String(answer || '');
  const lower = text.toLowerCase();
  const m = speechMetrics(text, 0);
  if (m.words < 3) return '';
  if (m.words < 30) return 'Could you expand on that a little? Walk me through it step by step.';
  if (category === 'behavioural') {
    if (!ACTION.test(text)) return 'What did you personally do there, step by step?';
    if (!RESULT.test(text)) return 'What was the outcome, and how did you know it had worked?';
    if (!/\d/.test(text)) return 'Can you put a number on the impact, even a rough one?';
    return '';
  }
  const missed = keywords
    .filter(k => !k.split('|').some(x => lower.includes(x.toLowerCase())))
    .map(k => k.split('|')[0].trim())
    .filter(k => /^[a-z][a-z \-]{3,}$/i.test(k));
  if (missed.length && missed.length >= keywords.length / 2) return `You didn't mention ${missed[0]}. How does that come into it?`;
  if (!EXAMPLE.test(text)) return 'Can you give a concrete example of where you have used this?';
  return '';
}

// A few questions built from the candidate's resume and the job description.
function ruleTailored({ resume, jobDescription, roleSkills = [], count }) {
  const out = [];
  if (resume) {
    const s = resume.sections || {};
    const lines = [s.experience, s.projects].filter(Boolean).join('\n').split(/\n|(?<=\.)\s+/)
      .map(l => l.replace(/^[•\-–*\s]+/, '').trim())
      .filter(l => l.split(/\s+/).length >= 6 && l.length <= 220);
    // Lines with numbers or strong verbs make the best talking points.
    lines.sort((a, b) => score(b) - score(a));
    for (const line of lines.slice(0, 2)) {
      out.push({ text: `Your resume says: “${line.replace(/[.;,]$/, '')}”. Walk me through it: what was your role, what was hardest, and what was the result?`,
        category: 'behavioural', topic: 'Your resume', source: 'resume',
        keywords: ['my role|i was|i built|i led|responsible', 'challenge|hard|difficult|problem', 'result|outcome|impact|improved', 'learn'] });
    }
    const strong = (resume.skills || []).filter(x => roleSkills.includes(x));
    if (strong.length) {
      const skill = strong[Math.floor(Math.random() * strong.length)];
      out.push({ text: `Your resume lists ${skill}. What is the most complex thing you have built with it, and what would you do differently now?`,
        category: 'technical', topic: skill, source: 'resume',
        keywords: [skill.toLowerCase(), 'built|developed|created|designed', 'challenge|problem|difficult', 'differently|improve|refactor|learn'] });
    }
  }
  if (jobDescription) {
    const jd = extractSkills(jobDescription).filter(x => !['Communication', 'Teamwork', 'Leadership'].includes(x));
    const have = new Set(resume?.skills || []);
    const missing = jd.filter(x => !have.has(x));
    const shared = jd.filter(x => have.has(x));
    if (missing.length) out.push({ text: `This job asks for ${missing[0]}, which isn't on your resume. How would you get productive with it in your first month?`,
      category: 'behavioural', topic: 'Job fit', source: 'jd',
      keywords: ['documentation|docs|course|tutorial', 'project|build|practice', 'ask|mentor|team|colleague', 'week|month|plan', 'related|similar|already know'] });
    if (shared.length) out.push({ text: `The job description mentions ${shared[0]}. Tell me about a time you used it to solve a real problem.`,
      category: 'technical', topic: shared[0], source: 'jd',
      keywords: [shared[0].toLowerCase(), 'problem|issue|challenge', 'i built|i used|i implemented|i wrote', 'result|outcome|impact'] });
  }
  // Interleave sources so both resume and job questions appear when space is tight.
  const bySource = { resume: out.filter(x => x.source === 'resume'), jd: out.filter(x => x.source === 'jd') };
  const mixed = [];
  while (mixed.length < count && (bySource.resume.length || bySource.jd.length)) {
    if (bySource.jd.length) mixed.push(bySource.jd.shift());
    if (mixed.length < count && bySource.resume.length) mixed.push(bySource.resume.shift());
  }
  return mixed.map(q => ({ ...q, model_answer: OUTLINE[q.category] }));
}
// Without Claude there is no written model answer for a personal question, so give the shape of one instead.
const OUTLINE = {
  behavioural: 'Outline of a strong answer: 1. Situation: one or two sentences on the project, the team and what was at stake. 2. Task: what you personally were responsible for. 3. Action: the specific steps you took, using "I", including one decision and why you made it. 4. Result: what changed, with a number if you can (time saved, users, percentage). 5. Reflection: one thing you learned or would do differently. Aim for about 90 seconds.',
  technical: 'Outline of a strong answer: 1. Name the problem and why it mattered. 2. Explain how you used the technology, with one concrete detail an expert would recognise. 3. Mention a trade-off or alternative you considered. 4. Give the result, with a number if you can. 5. Close with what you would improve now. Aim for about 90 seconds.',
};
const score = l => (/\d/.test(l) ? 2 : 0) + (/\b(built|led|designed|created|improved|reduced|launched|rebuilt|developed|implemented)\b/i.test(l) ? 1 : 0);

module.exports = { ruleFollowup, ruleTailored };
