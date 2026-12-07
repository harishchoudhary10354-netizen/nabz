'use strict';
const path = require('node:path');
const fs = require('node:fs');
// Node's built-in SQLite: no native compile step, works on any OS with Node 22.5+.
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
  `CREATE TABLE clinics (
     id INTEGER PRIMARY KEY,
     slug TEXT NOT NULL UNIQUE,
     name TEXT NOT NULL,
     doctor_name TEXT NOT NULL,
     qualification TEXT NOT NULL DEFAULT '',
     reg_no TEXT NOT NULL DEFAULT '',
     address TEXT NOT NULL DEFAULT '',
     phone TEXT NOT NULL DEFAULT '',
     timings TEXT NOT NULL DEFAULT 'Mon–Sat 9:30–1:30 and 5:30–8:30',
     fee INTEGER NOT NULL DEFAULT 300,
     avg_consult INTEGER NOT NULL DEFAULT 6,
     booking_open INTEGER NOT NULL DEFAULT 1,
     tz TEXT NOT NULL DEFAULT 'Asia/Kolkata',
     meds TEXT NOT NULL DEFAULT '[]',
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE users (
     id INTEGER PRIMARY KEY,
     clinic_id INTEGER NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
     email TEXT NOT NULL UNIQUE COLLATE NOCASE,
     name TEXT NOT NULL,
     role TEXT NOT NULL CHECK (role IN ('doctor','staff')),
     pass_hash TEXT NOT NULL,
     active INTEGER NOT NULL DEFAULT 1,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE TABLE sessions (
     id TEXT PRIMARY KEY,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires_at INTEGER NOT NULL
   );
   CREATE TABLE patients (
     id INTEGER PRIMARY KEY,
     clinic_id INTEGER NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     phone TEXT NOT NULL DEFAULT '',
     age INTEGER,
     sex TEXT NOT NULL DEFAULT '',
     chronic TEXT NOT NULL DEFAULT '',
     allergies TEXT NOT NULL DEFAULT '',
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   CREATE INDEX patients_phone ON patients(clinic_id, phone);
   CREATE INDEX patients_name ON patients(clinic_id, name);
   CREATE TABLE visits (
     id INTEGER PRIMARY KEY,
     clinic_id INTEGER NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
     patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
     day TEXT NOT NULL,
     token INTEGER NOT NULL,
     pos REAL NOT NULL,
     status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','serving','done','cancelled')),
     source TEXT NOT NULL DEFAULT 'desk' CHECK (source IN ('desk','online')),
     code TEXT NOT NULL UNIQUE,
     complaint TEXT NOT NULL DEFAULT '',
     vitals TEXT NOT NULL DEFAULT '{}',
     diagnosis TEXT NOT NULL DEFAULT '',
     advice TEXT NOT NULL DEFAULT '',
     meds TEXT NOT NULL DEFAULT '[]',
     followup_date TEXT,
     fee INTEGER,
     pay_mode TEXT,
     created_at INTEGER NOT NULL,
     called_at INTEGER,
     done_at INTEGER,
     UNIQUE (clinic_id, day, token)
   );
   CREATE INDEX visits_day ON visits(clinic_id, day, status);
   CREATE INDEX visits_patient ON visits(patient_id);
   CREATE TABLE followups (
     id INTEGER PRIMARY KEY,
     clinic_id INTEGER NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
     patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
     visit_id INTEGER NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
     due_date TEXT NOT NULL,
     reason TEXT NOT NULL DEFAULT '',
     status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','returned','dismissed')),
     reminded_at INTEGER,
     returned_visit_id INTEGER REFERENCES visits(id) ON DELETE SET NULL,
     returned_fee INTEGER
   );
   CREATE INDEX followups_due ON followups(clinic_id, status, due_date);`,
];

// Wraps fn so it runs inside one transaction; nested calls join the outer one.
function transaction(db, fn) {
  return (...args) => {
    if (db.__depth) { return fn(...args); }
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
}

module.exports = { open };
