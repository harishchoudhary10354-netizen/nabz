'use strict';
// Usage: npm run make-admin -- someone@example.com
const path = require('node:path');
const { open } = require('../src/db');

const email = (process.argv[2] || '').trim().toLowerCase();
if (!email) { console.error('Usage: npm run make-admin -- you@example.com'); process.exit(1); }
const db = open(process.env.DB_FILE || path.join(__dirname, '..', 'data', 'preppilot.db'));
const r = db.prepare('UPDATE users SET is_admin = 1 WHERE email = ?').run(email);
if (!r.changes) { console.error(`No account with email ${email}. Register first, then run this again.`); process.exit(1); }
console.log(`${email} is now an admin.`);
