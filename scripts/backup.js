'use strict';
// Safe online backup of the SQLite database: npm run backup
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const src = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'nabz.db');
const dir = process.env.BACKUP_DIR || path.join(path.dirname(src), 'backups');
fs.mkdirSync(dir, { recursive: true });
const out = path.join(dir, `nabz-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
const db = new DatabaseSync(src);
db.prepare('VACUUM INTO ?').run(out);
db.close();
console.log('Backup written to', out);
