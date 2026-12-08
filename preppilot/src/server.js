'use strict';
const path = require('node:path');
const { open } = require('./db');
const { createApp } = require('./app');

const PORT = Number(process.env.PORT) || 3000;
const DB_FILE = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'preppilot.db');
const prod = process.env.NODE_ENV === 'production';

// SEED_DEMO=1 loads demo accounts on every start (for free hosting where the disk is wiped on restart).
if (process.env.SEED_DEMO === '1') {
  const r = require('node:child_process').spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(__dirname, '..', 'scripts', 'seed-demo.js')], { env: { ...process.env, DB_FILE }, stdio: 'inherit' });
  if (r.status !== 0) console.error('Demo seed failed');
}

const db = open(DB_FILE);
const app = createApp(db, {
  secureCookies: prod,
  trustProxy: prod || process.env.TRUST_PROXY === '1',
  showResetLinks: !prod || process.env.SHOW_RESET_LINKS === '1',
  demoEnabled: process.env.DEMO_ENABLED !== '0',
});
const server = app.listen(PORT, () => {
  console.log(`PrepPilot AI running on http://localhost:${PORT} (db: ${DB_FILE})`);
  console.log(process.env.ANTHROPIC_API_KEY ? 'Answer scoring: Claude' : 'Answer scoring: built-in rules (set ANTHROPIC_API_KEY to use Claude)');
});

function shutdown() { server.close(() => { db.close(); process.exit(0); }); setTimeout(() => process.exit(0), 5000).unref(); }
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
