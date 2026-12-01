const express = require('express');
const { db } = require('../database/db');
const { asyncRoute, requireAuth, allowRoles } = require('../middleware/auth');
const router = express.Router();
const baseQuery = `SELECT d.id,d.user_id,u.full_name AS name,s.id AS specialization_id,s.name AS specialization,
 d.qualification,d.experience_years,d.fee_cents,d.bio,d.color
 FROM doctors d JOIN users u ON u.id=d.user_id JOIN specializations s ON s.id=d.specialization_id`;
router.get('/specializations', (req,res) => res.json(db.prepare('SELECT id,name,description FROM specializations ORDER BY name').all()));
router.get('/', (req,res) => {
  const where = ['d.is_active=1']; const values = [];
  if (typeof req.query.search === 'string' && req.query.search.trim()) { where.push('u.full_name LIKE ?'); values.push(`%${req.query.search.trim().slice(0,80)}%`); }
  if (req.query.specialization && Number.isInteger(Number(req.query.specialization))) { where.push('s.id=?'); values.push(Number(req.query.specialization)); }
  const doctors = db.prepare(`${baseQuery} WHERE ${where.join(' AND ')} ORDER BY u.full_name`).all(...values);
  res.json(doctors.map((d) => ({ ...d, experience: d.experience_years, fee: d.fee_cents / 100, nextAvailable: db.prepare("SELECT MIN(appointment_date) AS date FROM availability WHERE doctor_id=? AND is_active=1 AND appointment_date>=date('now','localtime')").get(d.id).date })));
});
router.get('/:id', (req,res) => {
  const doctor = db.prepare(`${baseQuery} WHERE d.id=? AND d.is_active=1`).get(Number(req.params.id));
  if (!doctor) return res.status(404).json({ error: 'Doctor not found.' });
  res.json({ ...doctor, experience: doctor.experience_years, fee: doctor.fee_cents / 100 });
});
router.get('/:id/appointments', requireAuth, allowRoles('doctor'), (req,res) => {
  const doctor = db.prepare('SELECT id FROM doctors WHERE user_id=?').get(req.session.user.id);
  if (!doctor || doctor.id !== Number(req.params.id)) return res.status(403).json({ error: 'You can only view your own schedule.' });
  res.json(db.prepare(`SELECT a.id,a.appointment_date AS date,a.start_time AS startTime,a.end_time AS endTime,a.status,a.patient_note AS patientNote,u.full_name AS patientName,u.email AS patientEmail,u.phone AS patientPhone
    FROM appointments a JOIN users u ON u.id=a.patient_id WHERE a.doctor_id=? ORDER BY a.appointment_date DESC,a.start_time DESC`).all(doctor.id));
});
module.exports = router;
