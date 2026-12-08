'use strict';
const path = require('node:path');
const fs = require('node:fs');
// Node's built-in SQLite: nothing to compile, works on any OS with Node 22.13+.
const { DatabaseSync } = require('node:sqlite');

function open(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.transaction = fn => transaction(db, fn);
  migrate(db);
  return db;
}

const MIGRATIONS = [
  `CREATE TABLE users (
     id INTEGER PRIMARY KEY,
     first_name TEXT NOT NULL,
     last_name TEXT NOT NULL DEFAULT '',
     email TEXT NOT NULL UNIQUE COLLATE NOCASE,
     pass_hash TEXT NOT NULL,
     target_role_id INTEGER REFERENCES job_roles(id) ON DELETE SET NULL,
     experience TEXT NOT NULL DEFAULT 'Fresher',
     difficulty TEXT NOT NULL DEFAULT 'beginner',
     is_admin INTEGER NOT NULL DEFAULT 0,
     status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     last_seen_at TEXT
   );
   CREATE TABLE sessions (
     id TEXT PRIMARY KEY,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires_at INTEGER NOT NULL
   );
   CREATE TABLE password_resets (
     token_hash TEXT PRIMARY KEY,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires_at INTEGER NOT NULL
   );
   CREATE TABLE job_roles (
     id INTEGER PRIMARY KEY,
     title TEXT NOT NULL UNIQUE COLLATE NOCASE,
     description TEXT NOT NULL DEFAULT '',
     skills TEXT NOT NULL DEFAULT '[]',
     active INTEGER NOT NULL DEFAULT 1,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE questions (
     id INTEGER PRIMARY KEY,
     role_id INTEGER REFERENCES job_roles(id) ON DELETE CASCADE,
     category TEXT NOT NULL CHECK (category IN ('behavioural','technical')),
     topic TEXT NOT NULL DEFAULT '',
     difficulty TEXT NOT NULL DEFAULT 'intermediate' CHECK (difficulty IN ('beginner','intermediate','advanced')),
     text TEXT NOT NULL,
     keywords TEXT NOT NULL DEFAULT '[]',
     active INTEGER NOT NULL DEFAULT 1
   );
   CREATE INDEX questions_role ON questions(role_id, active);
   CREATE TABLE resumes (
     id INTEGER PRIMARY KEY,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     filename TEXT NOT NULL,
     mime TEXT NOT NULL,
     size INTEGER NOT NULL,
     data BLOB NOT NULL,
     text TEXT NOT NULL DEFAULT '',
     skills TEXT NOT NULL DEFAULT '[]',
     sections TEXT NOT NULL DEFAULT '{}',
     uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX resumes_user ON resumes(user_id, id);
   CREATE TABLE interviews (
     id INTEGER PRIMARY KEY,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     role_id INTEGER REFERENCES job_roles(id) ON DELETE SET NULL,
     role_title TEXT NOT NULL,
     mode TEXT NOT NULL CHECK (mode IN ('video','voice')),
     experience TEXT NOT NULL DEFAULT '',
     difficulty TEXT NOT NULL DEFAULT 'intermediate',
     status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','evaluating','completed','abandoned')),
     time_limit_sec INTEGER NOT NULL,
     started_at INTEGER NOT NULL,
     completed_at INTEGER,
     duration_sec INTEGER,
     score INTEGER,
     scores TEXT NOT NULL DEFAULT '{}',
     metrics TEXT NOT NULL DEFAULT '{}',
     summary TEXT NOT NULL DEFAULT '',
     evaluator TEXT NOT NULL DEFAULT ''
   );
   CREATE INDEX interviews_user ON interviews(user_id, started_at);
   CREATE INDEX interviews_status ON interviews(status);
   CREATE TABLE answers (
     id INTEGER PRIMARY KEY,
     interview_id INTEGER NOT NULL REFERENCES interviews(id) ON DELETE CASCADE,
     position INTEGER NOT NULL,
     question_id INTEGER REFERENCES questions(id) ON DELETE SET NULL,
     question TEXT NOT NULL,
     category TEXT NOT NULL,
     topic TEXT NOT NULL DEFAULT '',
     keywords TEXT NOT NULL DEFAULT '[]',
     answer TEXT NOT NULL DEFAULT '',
     duration_sec INTEGER NOT NULL DEFAULT 0,
     skipped INTEGER NOT NULL DEFAULT 0,
     answered_at INTEGER,
     score INTEGER,
     feedback TEXT NOT NULL DEFAULT '{}',
     UNIQUE (interview_id, position)
   );
   CREATE TABLE completed_recommendations (
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     rec_key TEXT NOT NULL,
     completed_at TEXT NOT NULL DEFAULT (datetime('now')),
     PRIMARY KEY (user_id, rec_key)
   );`,
  // v2: follow-up questions, tailored questions, drills and retries, sharing, demo users, weekly goals.
  `ALTER TABLE interviews ADD COLUMN kind TEXT NOT NULL DEFAULT 'full';
   ALTER TABLE interviews ADD COLUMN focus TEXT NOT NULL DEFAULT '';
   ALTER TABLE interviews ADD COLUMN job_description TEXT NOT NULL DEFAULT '';
   ALTER TABLE interviews ADD COLUMN followups INTEGER NOT NULL DEFAULT 1;
   ALTER TABLE interviews ADD COLUMN retry_of_answer INTEGER;
   ALTER TABLE interviews ADD COLUMN share_token TEXT;
   CREATE UNIQUE INDEX interviews_share ON interviews(share_token) WHERE share_token IS NOT NULL;
   ALTER TABLE answers ADD COLUMN source TEXT NOT NULL DEFAULT 'bank';
   ALTER TABLE answers ADD COLUMN model_answer TEXT NOT NULL DEFAULT '';
   ALTER TABLE answers ADD COLUMN followup_q TEXT NOT NULL DEFAULT '';
   ALTER TABLE answers ADD COLUMN followup_a TEXT NOT NULL DEFAULT '';
   ALTER TABLE answers ADD COLUMN followup_sec INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE answers ADD COLUMN followup_done INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE questions ADD COLUMN model_answer TEXT NOT NULL DEFAULT '';
   ALTER TABLE users ADD COLUMN weekly_goal INTEGER NOT NULL DEFAULT 3;
   ALTER TABLE users ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0;`,
];

// Wraps fn so it runs inside one transaction; nested calls join the outer one.
function transaction(db, fn) {
  return (...args) => {
    if (db.__depth) return fn(...args);
    db.__depth = 1;
    db.exec('BEGIN IMMEDIATE');
    try {
      const out = fn(...args);
      db.exec('COMMIT');
      return out;
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch { /* already rolled back */ }
      throw e;
    } finally { db.__depth = 0; }
  };
}

function migrate(db) {
  const v = db.prepare('PRAGMA user_version').get().user_version;
  for (let i = v; i < MIGRATIONS.length; i++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[i]);
      db.exec(`PRAGMA user_version = ${i + 1}`);
    })();
  }
  require('./catalog').ensureCatalog(db);
}

module.exports = { open };
