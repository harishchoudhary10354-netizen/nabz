'use strict';
const path = require('node:path');
const { open } = require('./db');
const { createApp } = require('./app');

const PORT = Number(process.env.PORT) || 3000;
const DB_FILE = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'nabz.db');
const prod = process.env.NODE_ENV === 'production';

const db = open(DB_FILE);
const app = createApp(db, { secureCookies: prod, trustProxy: prod || process.env.TRUST_PROXY === '1' });
const server = app.listen(PORT, () => console.log(`Nabz running on http://localhost:${PORT} (db: ${DB_FILE})`));

function shutdown() { server.close(() => { db.close(); process.exit(0); }); setTimeout(() => process.exit(0), 5000).unref(); }
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
