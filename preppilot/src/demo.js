'use strict';
// Demo data: a candidate with a few past interviews that improve over time.
// Used by `npm run seed` and by the one-click "Try the demo" button.
const U = require('./util');
const { heuristicAnswer, coverage } = require('./evaluator');

const ANSWERS = {
  'Tell me about yourself.': 'I am a final year computer applications student. Over the last year I built three web projects with React and Node, including a library app used by 200 students. I enjoy frontend work because I like seeing my work used, and I am looking for a role where I can keep learning and contribute to a product team.',
  'Explain the difference between let, const and var in JavaScript.': 'var is function scoped and hoisted, while let and const are block scoped. const cannot be reassigned, although an object declared with const can still be changed. For example, in a for loop let gives each iteration its own value. Using let before its declaration throws an error because of the temporal dead zone.',
  'How does the CSS box model work?': 'Every element is a box made of the content, then padding, then the border, then the margin outside it. By default width only covers the content, so I set box-sizing to border-box, which makes the width include padding and border. For example, a 200 pixel card then stays 200 pixels wide.',
  'When would you use Flexbox and when would you use CSS Grid?': 'Flexbox is one-dimensional, so I use it to align items in a row or column, like a navbar. Grid is two-dimensional, rows and columns together, so I use it for page layout. For example, a card gallery is easier in grid, and the buttons inside each card are aligned with flexbox.',
  'What is a closure in JavaScript? Give a practical example.': 'A closure is a function that remembers the variables from its outer scope even after the outer function has returned. For example, a counter function can keep a private count variable that only the returned function can change. I have used this for debouncing input handlers.',
  'Explain the event loop and how promises and async/await fit into it.': 'JavaScript runs on one call stack. Asynchronous work like timers and network requests is handled outside it, and callbacks wait in a queue. Promise callbacks go into the microtask queue, which runs before the next task. async and await are syntax on top of promises, so code after an await runs as a microtask, which keeps the page non-blocking.',
};
const FALLBACK = 'In my last project I had to solve this. I looked at the problem, tried a simple approach first, measured the result and improved it step by step. As a result the feature shipped on time.';
// Days ago for each past interview, oldest first.
const DAYS_AGO = [22, 15, 8, 2, 1];

const RESUME = `Demo Candidate
demo@preppilot.example | +91 98765 43210

Summary
Final year BCA student who builds fast, accessible web apps with React and Node.js.

Experience
Frontend Intern, Brightlabs (Jan 2026 – Jun 2026)
- Rebuilt the signup flow in React and TypeScript, cutting drop-off by 18% for 40,000 monthly visitors.
- Added Jest and Testing Library tests, raising coverage from 20% to 65%.

Projects
Campus Library App: React, Node.js, Express and MongoDB app used by 200 students to reserve books.
Portfolio site built with HTML, CSS and JavaScript, scoring 100 on Lighthouse accessibility.

Education
Bachelor of Computer Applications, 2026

Skills
JavaScript, React, HTML, CSS, Node.js, Git, REST APIs, Figma
`;

function createDemoUser(db, { first = 'Demo', last = 'Candidate', email, pw, roleTitle = 'Frontend Developer', isAdmin = false, isDemo = false, interviews = DAYS_AGO.length, withResume = true }) {
  const old = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (old) db.prepare('DELETE FROM users WHERE id = ?').run(old.id);
  const r = db.prepare('SELECT * FROM job_roles WHERE title = ?').get(roleTitle);
  const uid = Number(db.prepare("INSERT INTO users (first_name, last_name, email, pass_hash, target_role_id, experience, difficulty, is_admin, is_demo, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', '-40 days'))")
    .run(first, last, email, U.hashPassword(pw), r.id, 'Fresher', 'beginner', isAdmin ? 1 : 0, isDemo ? 1 : 0).lastInsertRowid);
  if (withResume) {
    const { extractSkills } = require('./catalog');
    const sections = {
      name: 'Demo Candidate', email: 'demo@preppilot.example', phone: '+91 98765 43210',
      summary: 'Final year BCA student who builds fast, accessible web apps with React and Node.js.',
      experience: RESUME.split('Experience\n')[1].split('\n\nProjects')[0],
      projects: RESUME.split('Projects\n')[1].split('\n\nEducation')[0],
      education: 'Bachelor of Computer Applications, 2026', certifications: '',
    };
    db.prepare('INSERT INTO resumes (user_id, filename, mime, size, data, text, skills, sections) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(uid, 'demo-resume.txt', 'text/plain', Buffer.byteLength(RESUME), Buffer.from(RESUME), RESUME, JSON.stringify(extractSkills(RESUME)), JSON.stringify(sections));
  }
  const texts = Object.keys(ANSWERS);
  const qs = db.prepare('SELECT * FROM questions WHERE (role_id = ? OR role_id IS NULL) AND active = 1').all(r.id)
    .filter(x => texts.includes(x.text)).sort((a, b) => texts.indexOf(a.text) - texts.indexOf(b.text));
  const days = DAYS_AGO.slice(-interviews);
  days.forEach((ago, k) => {
    const started = Date.now() - ago * 864e5 - 3 * 3600e3;
    const iid = Number(db.prepare("INSERT INTO interviews (user_id, role_id, role_title, mode, experience, difficulty, status, time_limit_sec, started_at) VALUES (?, ?, ?, ?, 'Fresher', 'beginner', 'in_progress', ?, ?)")
      .run(uid, r.id, r.title, k % 2 ? 'voice' : 'video', qs.length * 150, started).lastInsertRowid);
    const results = [];
    qs.forEach((qq, i) => {
      const full = (ANSWERS[qq.text] || FALLBACK).split(' ');
      const keep = Math.ceil(full.length * (0.3 + 0.7 * (days.length > 1 ? k / (days.length - 1) : 1)));
      const text = full.slice(0, keep).join(' ').replace(/[,;.]?$/, '.');
      const a = { category: qq.category, keywords: U.json(qq.keywords, []), answer: text, duration_sec: Math.round(text.split(' ').length / 2.2), skipped: 0 };
      const res = heuristicAnswer(a);
      results.push(res);
      db.prepare('INSERT INTO answers (interview_id, position, question_id, question, category, topic, keywords, answer, duration_sec, answered_at, score, feedback, model_answer) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(iid, i + 1, qq.id, qq.text, qq.category, qq.topic, qq.keywords, text, a.duration_sec, started + i * 60e3, res.score,
          JSON.stringify({ scores: res.scores, metrics: res.metrics, strengths: res.strengths, improvements: res.improvements, tip: res.tip, covered: coverage(a) }), qq.model_answer || '');
    });
    const avg = key => Math.round(results.reduce((n, x) => n + x.scores[key], 0) / results.length);
    const score = Math.round(results.reduce((n, x) => n + x.score, 0) / results.length);
    db.prepare("UPDATE interviews SET status = 'completed', completed_at = ?, duration_sec = ?, score = ?, scores = ?, metrics = ?, summary = ?, evaluator = 'rules' WHERE id = ?")
      .run(started + 12 * 60e3, 720, score, JSON.stringify({ technical: avg('technical'), communication: avg('communication'), confidence: avg('confidence'), clarity: avg('clarity') }),
        JSON.stringify({ answered: results.length, skipped: 0, words: results.reduce((n, x) => n + x.metrics.words, 0), fillers: results.reduce((n, x) => n + x.metrics.fillers, 0), wpm: 128 }),
        k === days.length - 1 ? 'Your answers were clear and well structured. Add one concrete example to every technical answer to push your score higher.' : 'Your answers were on topic but short. Explain how things work and back each point with an example.', iid);
  });
  return uid;
}

// Throwaway demo accounts are deleted once their (one-day) session has expired.
function purgeDemoUsers(db) {
  return db.prepare('DELETE FROM users WHERE is_demo = 1 AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = users.id AND s.expires_at > ?)').run(Date.now()).changes;
}

module.exports = { createDemoUser, purgeDemoUsers };
