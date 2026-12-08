'use strict';
// Starting catalog: job roles, question bank and the skill dictionary used to read resumes.
// Admins can add roles and questions from the admin panel; this only seeds an empty database.

// Canonical skill name -> regex that finds it in free text.
const SKILLS = {
  'HTML': /\bhtml5?\b/i,
  'CSS': /\bcss3?\b|\bsass\b|\bscss\b|tailwind/i,
  'JavaScript': /\bjavascript\b|\bjs\b|\bes6\b|ecmascript/i,
  'TypeScript': /\btypescript\b/i,
  'React': /\breact(\.js|js)?\b/i,
  'Angular': /\bangular\b/i,
  'Vue': /\bvue(\.js)?\b/i,
  'Next.js': /\bnext\.?js\b/i,
  'Node.js': /\bnode(\.js|js)?\b/i,
  'Express': /\bexpress(\.js)?\b/i,
  'REST APIs': /\brest(ful)?\b|\bapis?\b/i,
  'GraphQL': /\bgraphql\b/i,
  'SQL': /\bsql\b|mysql|postgres(ql)?|sqlite/i,
  'MongoDB': /\bmongo(db)?\b/i,
  'Git': /\bgit(hub|lab)?\b/i,
  'Docker': /\bdocker\b|container/i,
  'AWS': /\baws\b|amazon web services/i,
  'Linux': /\blinux\b|\bbash\b|shell scripting/i,
  'Testing': /\btest(ing|s)?\b|jest|cypress|unit test|pytest|junit/i,
  'Responsive Design': /responsive|mobile[- ]first|media quer/i,
  'Accessibility': /accessib|\ba11y\b|wcag|aria/i,
  'Performance': /performance|optimi[sz]/i,
  'Authentication': /authenticat|\boauth\b|\bjwt\b/i,
  'Python': /\bpython\b/i,
  'Java': /\bjava\b(?!script)/i,
  'C++': /c\+\+/i,
  'OOP': /\boop\b|object[- ]oriented/i,
  'Data Structures': /data structures?/i,
  'Algorithms': /algorithm/i,
  'System Design': /system design|scalab|microservice|distributed/i,
  'Excel': /\bexcel\b|spreadsheet|vlookup|pivot/i,
  'Pandas': /\bpandas\b|numpy/i,
  'Statistics': /statistic|regression|hypothesis|probability/i,
  'Data Visualization': /visuali[sz]|dashboard|matplotlib|seaborn/i,
  'Power BI': /power ?bi/i,
  'Tableau': /\btableau\b/i,
  'Data Cleaning': /data clean|cleaning|wrangl|etl\b/i,
  'Machine Learning': /machine learning|\bml\b|scikit|tensorflow|pytorch/i,
  'Figma': /\bfigma\b/i,
  'Wireframing': /wirefram/i,
  'Prototyping': /prototyp/i,
  'User Research': /user research|interviews? with users|personas?|survey/i,
  'Usability Testing': /usability/i,
  'Design Systems': /design system|component librar|style ?guide/i,
  'Interaction Design': /interaction design|micro-?interaction|user flows?/i,
  'Communication': /communicat|presentation|stakeholder/i,
  'Leadership': /\bled\b|lead(ership|ing)|mentor/i,
  'Teamwork': /team|collaborat/i,
};

function extractSkills(text) {
  return Object.entries(SKILLS).filter(([, re]) => re.test(text)).map(([name]) => name);
}

const ROLES = [
  { title: 'Frontend Developer', description: 'Builds the parts of web apps people see and use.',
    skills: ['HTML', 'CSS', 'JavaScript', 'TypeScript', 'React', 'Git', 'Responsive Design', 'Accessibility', 'REST APIs', 'Testing', 'Performance'] },
  { title: 'Full Stack Developer', description: 'Works across the browser, the server and the database.',
    skills: ['JavaScript', 'TypeScript', 'React', 'Node.js', 'Express', 'SQL', 'REST APIs', 'Authentication', 'Git', 'Docker', 'Testing'] },
  { title: 'Software Engineer', description: 'Designs, builds and maintains software systems.',
    skills: ['Data Structures', 'Algorithms', 'OOP', 'Java', 'Python', 'SQL', 'Git', 'System Design', 'Testing', 'Linux'] },
  { title: 'Data Analyst', description: 'Turns data into answers and decisions.',
    skills: ['SQL', 'Excel', 'Python', 'Pandas', 'Statistics', 'Data Visualization', 'Power BI', 'Tableau', 'Data Cleaning', 'Communication'] },
  { title: 'UI/UX Designer', description: 'Researches users and designs clear, usable products.',
    skills: ['Figma', 'Wireframing', 'Prototyping', 'User Research', 'Usability Testing', 'Design Systems', 'Accessibility', 'Interaction Design', 'Communication'] },
];

// keywords: terms a strong answer usually mentions. "a|b" means either counts.
const B = (topic, difficulty, text, keywords) => ({ category: 'behavioural', topic, difficulty, text, keywords });
const T = (topic, difficulty, text, keywords) => ({ category: 'technical', topic, difficulty, text, keywords });

const BEHAVIOURAL = [
  B('Introduction', 'beginner', 'Tell me about yourself.', ['experience|worked|intern|job', 'project|built|developed', 'skill|good at|strength|enjoy', 'role|position', 'goal|looking|hope']),
  B('Motivation', 'beginner', 'Why are you interested in this role?', ['interest|passion|enjoy', 'skill', 'learn|grow', 'company|team|product', 'impact|contribute']),
  B('Projects', 'beginner', 'Walk me through a project you are proud of.', ['problem', 'built|developed|designed', 'team|myself', 'result|outcome|impact', 'learn']),
  B('Challenges', 'intermediate', 'Tell me about a challenging problem you solved. What was your approach?', ['situation|context', 'task|goal', 'action|approach|steps', 'result|outcome', 'learn']),
  B('Teamwork', 'intermediate', 'Describe a time you disagreed with a teammate. How did you handle it?', ['listen|understand', 'discuss|conversation|talk', 'compromise|agree|resolve', 'data|evidence', 'result|outcome']),
  B('Failure', 'intermediate', 'Tell me about a time you made a mistake or failed. What did you learn?', ['mistake|fail', 'responsib|own', 'fix|correct|recover', 'learn', 'now|since|changed']),
  B('Deadlines', 'intermediate', 'How do you handle tight deadlines and competing priorities?', ['prioriti', 'plan|break down|list', 'communicat|update|stakeholder', 'focus', 'trade-?off|scope']),
  B('Learning', 'beginner', 'How do you learn a new technology or skill quickly?', ['documentation|docs|course|tutorial', 'practice|build|project', 'example', 'mentor|ask|community', 'time']),
  B('Leadership', 'advanced', 'Tell me about a time you took the lead without being asked.', ['situation|noticed', 'initiative|took', 'team|others', 'result|impact', 'learn']),
  B('Feedback', 'intermediate', 'Describe a time you received critical feedback. What did you do with it?', ['feedback', 'listen|understand', 'improve|change', 'result|better', 'grateful|appreciate|value']),
];

const TECHNICAL = {
  'Frontend Developer': [
    T('JavaScript', 'beginner', 'Explain the difference between let, const and var in JavaScript.', ['scope', 'block', 'function', 'hoist', 'reassign', 'temporal dead zone|tdz']),
    T('CSS', 'beginner', 'How does the CSS box model work?', ['content', 'padding', 'border', 'margin', 'box-sizing']),
    T('CSS', 'intermediate', 'When would you use Flexbox and when would you use CSS Grid?', ['one-dimensional|one dimension|row or column', 'two-dimensional|two dimension|rows and columns', 'layout', 'align', 'example']),
    T('JavaScript', 'intermediate', 'What is a closure in JavaScript? Give a practical example.', ['function', 'scope', 'outer|enclosing', 'variable', 'example|counter|private']),
    T('JavaScript', 'intermediate', 'Explain the event loop and how promises and async/await fit into it.', ['call stack|stack', 'queue', 'microtask', 'promise', 'async|await', 'non-blocking|asynchronous']),
    T('React', 'intermediate', 'How do state and props differ in React, and when would you lift state up?', ['state', 'props', 'parent', 'child', 'immutable|read-only', 'share']),
    T('React', 'advanced', 'How would you find and fix a performance problem in a React app?', ['profil', 're-render|rerender', 'memo|usememo|usecallback', 'key', 'lazy|split', 'measure']),
    T('Accessibility', 'intermediate', 'How do you make a web page accessible?', ['semantic', 'aria', 'keyboard', 'contrast', 'alt', 'screen reader']),
    T('Performance', 'advanced', 'A page loads slowly. How would you investigate and speed it up?', ['network|devtools|lighthouse', 'bundle|size', 'image', 'cache', 'lazy', 'render-blocking|critical']),
  ],
  'Full Stack Developer': [
    T('APIs', 'beginner', 'What makes an API RESTful?', ['resource', 'http method|get|post', 'stateless', 'status code', 'json']),
    T('Databases', 'intermediate', 'When would you choose SQL over a NoSQL database?', ['relational|schema', 'join', 'transaction|acid', 'scale|flexible', 'document']),
    T('Security', 'intermediate', 'How would you store user passwords securely?', ['hash', 'salt', 'bcrypt|scrypt|argon', 'never plain|plaintext', 'slow']),
    T('Auth', 'intermediate', 'Compare session cookies and JWTs for authentication.', ['session', 'cookie', 'token|jwt', 'stateless', 'revoke|expire', 'httponly']),
    T('Node.js', 'intermediate', 'How does Node.js handle many requests at once with a single thread?', ['event loop', 'non-blocking|asynchronous', 'i/o|io', 'callback|promise', 'worker|cpu']),
    T('Security', 'advanced', 'How do you protect a web app from SQL injection and XSS?', ['parameter|prepared', 'escape|encode', 'sanitiz|validat', 'content security policy|csp', 'input']),
    T('Architecture', 'advanced', 'How would you design the backend for a simple URL shortener?', ['database|store', 'unique|hash|id', 'redirect', 'cache', 'scale']),
    T('DevOps', 'intermediate', 'What problem does Docker solve and how would you use it?', ['container', 'image', 'environment|consistent', 'dependencies', 'deploy']),
  ],
  'Software Engineer': [
    T('Data Structures', 'beginner', 'What is the difference between an array and a linked list?', ['contiguous|memory', 'index|access', 'insert|delete', 'pointer|node', 'o(1)|o(n)|complexity']),
    T('Algorithms', 'beginner', 'Explain Big O notation with an example.', ['time', 'space', 'input size|n', 'worst', 'o(n)|o(log n)|o(1)']),
    T('Data Structures', 'intermediate', 'How does a hash map work and what happens on a collision?', ['hash function', 'bucket|array', 'collision', 'chaining|probing', 'o(1)']),
    T('OOP', 'intermediate', 'Explain the four pillars of object-oriented programming.', ['encapsulation', 'inheritance', 'polymorphism', 'abstraction', 'example']),
    T('Algorithms', 'intermediate', 'How would you detect a cycle in a linked list?', ['two pointers|slow and fast|floyd', 'slow', 'fast', 'meet', 'o(n)']),
    T('Concurrency', 'advanced', 'What is a race condition and how do you prevent one?', ['shared', 'thread', 'lock|mutex', 'atomic', 'order|timing']),
    T('System Design', 'advanced', 'How would you design a rate limiter for an API?', ['token bucket|leaky bucket|sliding window|fixed window', 'per user|key|ip', 'store|redis|memory', 'distributed', '429']),
    T('Testing', 'intermediate', 'How do unit, integration and end-to-end tests differ?', ['unit', 'integration', 'end-to-end|e2e', 'isolat|mock', 'speed|fast|slow']),
  ],
  'Data Analyst': [
    T('SQL', 'beginner', 'What is the difference between INNER JOIN and LEFT JOIN?', ['match', 'both tables', 'all rows|every row', 'left', 'null']),
    T('SQL', 'intermediate', 'How do GROUP BY and HAVING work together?', ['group', 'aggregate|count|sum|avg', 'having', 'where', 'filter']),
    T('Data Cleaning', 'beginner', 'How do you handle missing or duplicate data in a dataset?', ['missing|null', 'duplicate', 'remove|drop', 'impute|fill', 'why|cause|bias']),
    T('Statistics', 'intermediate', 'Explain the difference between correlation and causation.', ['correlat', 'causat', 'confound|third variable', 'experiment|a/b|randomi', 'example']),
    T('Statistics', 'intermediate', 'How would you analyse the results of an A/B test?', ['control', 'variant|treatment', 'sample size', 'significan|p-value', 'metric']),
    T('Visualization', 'beginner', 'How do you choose the right chart for your data?', ['comparison|compare', 'trend|time', 'distribution', 'bar|line|scatter', 'audience']),
    T('Business', 'advanced', 'Sales dropped 15% last month. How would you find out why?', ['segment|break down', 'region|product|channel', 'compare|baseline', 'data quality', 'hypothes', 'stakeholder']),
    T('Python', 'intermediate', 'How would you use pandas to find the top 5 customers by revenue?', ['groupby', 'sum', 'sort_values|sort|nlargest', 'head|5', 'dataframe']),
  ],
  'UI/UX Designer': [
    T('Process', 'beginner', 'Walk me through your design process.', ['research', 'define|problem', 'wirefram|sketch', 'prototype', 'test|feedback', 'iterate']),
    T('Research', 'intermediate', 'How do you decide which user research method to use?', ['goal|question', 'qualitative', 'quantitative', 'interview', 'survey|usability']),
    T('Usability', 'intermediate', 'How would you run a usability test on a new checkout flow?', ['task', 'participant|user', 'observe|think aloud', 'metric|success rate|time', 'findings|iterate']),
    T('Design Systems', 'intermediate', 'What makes a design system useful to a team?', ['component', 'consisten', 'token|color|typography', 'documentation', 'reuse|speed']),
    T('Accessibility', 'intermediate', 'How do you design for accessibility?', ['contrast', 'wcag', 'keyboard', 'screen reader', 'text size|font|readable']),
    T('Critique', 'advanced', 'Stakeholders disagree with your design. How do you handle it?', ['listen|understand', 'goal|objective', 'data|research|evidence', 'test', 'compromise|align']),
    T('Metrics', 'advanced', 'How do you measure whether a design change was successful?', ['metric|kpi', 'baseline|before', 'conversion|completion', 'a/b|experiment', 'qualitative|feedback']),
  ],
};

const MODEL_ANSWERS = require('./model-answers');

function ensureCatalog(db) {
  if (db.prepare('SELECT COUNT(*) n FROM job_roles').get().n > 0) {
    // Fill in example answers for built-in questions that don't have one yet.
    const set = db.prepare("UPDATE questions SET model_answer = ? WHERE text = ? AND model_answer = ''");
    for (const [text, answer] of Object.entries(MODEL_ANSWERS)) set.run(answer, text);
    return;
  }
  const addRole = db.prepare('INSERT INTO job_roles (title, description, skills) VALUES (?, ?, ?)');
  const addQ = db.prepare('INSERT INTO questions (role_id, category, topic, difficulty, text, keywords, model_answer) VALUES (?, ?, ?, ?, ?, ?, ?)');
  db.transaction(() => {
    for (const q of BEHAVIOURAL) addQ.run(null, q.category, q.topic, q.difficulty, q.text, JSON.stringify(q.keywords), MODEL_ANSWERS[q.text] || '');
    for (const r of ROLES) {
      const id = Number(addRole.run(r.title, r.description, JSON.stringify(r.skills)).lastInsertRowid);
      for (const q of TECHNICAL[r.title] || []) addQ.run(id, q.category, q.topic, q.difficulty, q.text, JSON.stringify(q.keywords), MODEL_ANSWERS[q.text] || '');
    }
  })();
}

module.exports = { SKILLS, extractSkills, ensureCatalog, ROLES };
