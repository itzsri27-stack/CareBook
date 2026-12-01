const session = require('express-session');
const Database = require('better-sqlite3');
const path = require('node:path');

class SQLiteSessionStore extends session.Store {
  constructor(options = {}) {
    super();
    const filename = options.filename || path.join(__dirname, 'sessions.sqlite');
    this.db = new Database(filename);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('busy_timeout = 5000');
    this.db.exec(`CREATE TABLE IF NOT EXISTS sessions (
      sid TEXT PRIMARY KEY,
      sess TEXT NOT NULL,
      expires INTEGER NOT NULL
    ); CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);`);
    this.statements = {
      get: this.db.prepare('SELECT sess,expires FROM sessions WHERE sid=?'),
      set: this.db.prepare('INSERT INTO sessions(sid,sess,expires) VALUES (?,?,?) ON CONFLICT(sid) DO UPDATE SET sess=excluded.sess,expires=excluded.expires'),
      remove: this.db.prepare('DELETE FROM sessions WHERE sid=?'),
      touch: this.db.prepare('UPDATE sessions SET expires=? WHERE sid=?'),
      clear: this.db.prepare('DELETE FROM sessions'),
      length: this.db.prepare('SELECT COUNT(*) AS count FROM sessions WHERE expires>?'),
      prune: this.db.prepare('DELETE FROM sessions WHERE expires<=?')
    };
    this.pruneTimer = setInterval(() => {
      try { this.statements.prune.run(Date.now()); } catch (error) { this.emit('error', error); }
    }, 60 * 60 * 1000);
    this.pruneTimer.unref();
  }
  get(sid, callback) {
    try {
      const row = this.statements.get.get(sid);
      if (!row) return callback(null, null);
      if (row.expires <= Date.now()) { this.statements.remove.run(sid); return callback(null, null); }
      callback(null, JSON.parse(row.sess));
    } catch (error) { callback(error); }
  }
  set(sid, sess, callback = () => {}) {
    try {
      const expires = sess.cookie && sess.cookie.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + 24 * 60 * 60 * 1000;
      this.statements.set.run(sid, JSON.stringify(sess), expires);
      callback(null);
    } catch (error) { callback(error); }
  }
  touch(sid, sess, callback = () => {}) {
    try {
      const expires = sess.cookie && sess.cookie.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + 24 * 60 * 60 * 1000;
      this.statements.touch.run(expires, sid);
      callback(null);
    } catch (error) { callback(error); }
  }
  destroy(sid, callback = () => {}) {
    try { this.statements.remove.run(sid); callback(null); } catch (error) { callback(error); }
  }
  clear(callback = () => {}) {
    try { this.statements.clear.run(); callback(null); } catch (error) { callback(error); }
  }
  length(callback) {
    try { callback(null, this.statements.length.get(Date.now()).count); } catch (error) { callback(error); }
  }
  close() {
    clearInterval(this.pruneTimer);
    this.db.close();
  }
}
module.exports = SQLiteSessionStore;
