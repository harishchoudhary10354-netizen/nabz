'use strict';
// Safe online backup of the SQLite database: npm run backup
const path = require('node:path');
const fs = require('node:fs');
const Database = require('better-sqlite3');
const src = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'nabz.db');
const dir = process.env.BACKUP_DIR || path.join(path.dirname(src), 'backups');
fs.mkdirSync(dir, { recursive: true });
const out = path.join(dir, `nabz-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
const db = new Database(src, { readonly: true });
db.backup(out).then(() => { console.log('Backup written to', out); db.close(); }).catch(e => { console.error(e); process.exit(1); });
