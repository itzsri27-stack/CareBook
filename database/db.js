const path = require('node:path');
const fs = require('node:fs');
const Database = require('better-sqlite3');

const dbDirectory = path.join(__dirname);
fs.mkdirSync(dbDirectory, { recursive: true });
const db = new Database(process.env.DATABASE_FILE || path.join(dbDirectory, 'doctor_appointment.db'));
db.pragma('foreign_keys = ON');
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL CHECK(length(trim(full_name)) BETWEEN 2 AND 100),
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    phone TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('patient','doctor','admin')),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS admins (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS specializations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    description TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS doctors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    specialization_id INTEGER NOT NULL REFERENCES specializations(id) ON DELETE RESTRICT,
    qualification TEXT NOT NULL,
    experience_years INTEGER NOT NULL DEFAULT 0 CHECK(experience_years BETWEEN 0 AND 80),
    fee_cents INTEGER NOT NULL CHECK(fee_cents >= 0),
    bio TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '#dceef7',
    is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1))
  );
  CREATE TABLE IF NOT EXISTS availability (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE CASCADE,
    appointment_date TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK(end_time > start_time),
    UNIQUE(doctor_id, appointment_date, start_time)
  );
  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    doctor_id INTEGER NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
    availability_id INTEGER NOT NULL REFERENCES availability(id) ON DELETE RESTRICT,
    appointment_date TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    patient_note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending','Confirmed','Cancelled','Rejected','Completed')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE UNIQUE INDEX IF NOT EXISTS one_active_booking_per_slot
    ON appointments(doctor_id, appointment_date, start_time)
    WHERE status IN ('Pending','Confirmed');
  CREATE INDEX IF NOT EXISTS appointments_patient_date ON appointments(patient_id, appointment_date DESC);
  CREATE INDEX IF NOT EXISTS appointments_doctor_date ON appointments(doctor_id, appointment_date, start_time);
  CREATE INDEX IF NOT EXISTS availability_lookup ON availability(doctor_id, appointment_date, is_active);
`);
// Upgrade databases created before account activation was added.
if (!db.pragma('table_info(users)').some((column) => column.name === 'is_active')) {
  db.exec('ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1))');
}

function transaction(fn) {
  return db.transaction(fn).immediate();
}

module.exports = { db, transaction };
