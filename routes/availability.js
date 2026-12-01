const express = require('express');
const { db } = require('../database/db');
const { requireAuth, allowRoles, localSlotIsFuture, asyncRoute } = require('../middleware/auth');
const router = express.Router();
router.get('/doctor/:id', (req,res) => {
  const id = Number(req.params.id);
  const slots = db.prepare(`SELECT v.id,v.appointment_date AS date,v.start_time AS startTime,v.end_time AS endTime
    FROM availability v JOIN doctors d ON d.id=v.doctor_id
    WHERE v.doctor_id=? AND v.is_active=1 AND d.is_active=1 AND (v.appointment_date>date('now','localtime') OR (v.appointment_date=date('now','localtime') AND v.start_time>time('now','localtime')))
    AND NOT EXISTS (SELECT 1 FROM appointments a WHERE a.availability_id=v.id AND a.status IN ('Pending','Confirmed'))
    ORDER BY v.appointment_date,v.start_time`).all(id);
  res.json(slots);
});
router.get('/mine', requireAuth, allowRoles('doctor'), (req,res) => {
  const doctor = db.prepare('SELECT id FROM doctors WHERE user_id=?').get(req.session.user.id);
  res.json(doctor ? db.prepare('SELECT id,appointment_date AS date,start_time AS startTime,end_time AS endTime,is_active AS isActive FROM availability WHERE doctor_id=? ORDER BY appointment_date,start_time').all(doctor.id) : []);
});
router.post('/', requireAuth, allowRoles('doctor'), asyncRoute(async (req,res) => {
  const doctor = db.prepare('SELECT id FROM doctors WHERE user_id=? AND is_active=1').get(req.session.user.id);
  if (!doctor) return res.status(403).json({ error: 'Doctor profile is inactive.' });
  const { date, startTime, endTime } = req.body;
  if (!localSlotIsFuture(date, startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime || '') || endTime <= startTime) return res.status(400).json({ error: 'Choose a future date and a valid time range.' });
  if (new Date(`${date}T${endTime}:00`).getTime() - new Date(`${date}T${startTime}:00`).getTime() > 4 * 60 * 60 * 1000) return res.status(400).json({ error: 'A slot cannot be longer than four hours.' });
  try {
    const result = db.prepare('INSERT INTO availability(doctor_id,appointment_date,start_time,end_time) VALUES (?,?,?,?)').run(doctor.id,date,startTime,endTime);
    res.status(201).json({ id: result.lastInsertRowid, date, startTime, endTime });
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'That time slot already exists.' });
    throw error;
  }
}));
router.delete('/:id', requireAuth, allowRoles('doctor'), (req,res) => {
  const doctor = db.prepare('SELECT id FROM doctors WHERE user_id=?').get(req.session.user.id);
  if (!doctor) return res.status(404).json({ error: 'Doctor profile not found.' });
  const result = db.prepare(`UPDATE availability SET is_active=0 WHERE id=? AND doctor_id=? AND is_active=1
    AND NOT EXISTS(SELECT 1 FROM appointments WHERE availability_id=? AND status IN ('Pending','Confirmed'))`).run(Number(req.params.id),doctor.id,Number(req.params.id));
  if (!result.changes) return res.status(409).json({ error: 'This slot is booked or no longer available and cannot be removed.' });
  res.json({ ok: true });
});
module.exports = router;
