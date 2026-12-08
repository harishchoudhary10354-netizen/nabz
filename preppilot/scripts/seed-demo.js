'use strict';
// Creates demo accounts with a few completed interviews.
//   demo@preppilot.example  / demo12345  (candidate)
//   admin@preppilot.example / admin12345 (admin)
const path = require('node:path');
const { open } = require('../src/db');
const { createDemoUser } = require('../src/demo');

const db = open(process.env.DB_FILE || path.join(__dirname, '..', 'data', 'preppilot.db'));
createDemoUser(db, { email: 'demo@preppilot.example', pw: 'demo12345' });
createDemoUser(db, { first: 'Site', last: 'Admin', email: 'admin@preppilot.example', pw: 'admin12345', roleTitle: 'Software Engineer', isAdmin: true, interviews: 0, withResume: false });
console.log('Demo accounts ready:\n  demo@preppilot.example / demo12345\n  admin@preppilot.example / admin12345');
