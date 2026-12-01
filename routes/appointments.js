const express = require('express');
const { db, transaction } = require('../database/db');
const { requireAuth, allowRoles, asyncRoute, localSlotIsFuture } = require('../middleware/auth');
const router = express.Router();
const patientAppointments = `SELECT a.id,a.appointment_date AS date,a.start_time AS startTime,a.end_time AS endTime,a.status,a.patient_note AS patientNote,a.created_at AS createdAt,
 d.id AS doctorId,u.full_name AS doctorName,s.name AS specialization,d.qualification,d.fee_cents/100.0 AS fee
 FROM appointments a JOIN doctors d ON d.id=a.doctor_id JOIN users u ON u.id=d.user_id JOIN specializations s ON s.id=d.specialization_id`;
router.use(requireAuth);
router.post('/', allowRoles('patient'), asyncRoute(async (req,res) => {
  const slotId = Number(req.body.availabilityId);
  const note = typeof req.body.patientNote === 'string' ? req.body.patientNote.trim().slice(0,500) : '';
  if (!Number.isSafeInteger(slotId) || slotId < 1) return res.status(400).json({ error: 'Choose an available appointment time.' });
  let appointmentId;
  try {
    appointmentId = transaction(() => {
      const slot = db.prepare(`SELECT v.*,d.is_active AS doctor_active,d.fee_cents FROM availability v JOIN doctors d ON d.id=v.doctor_id WHERE v.id=? AND v.is_active=1`).get(slotId);
      if (!slot || !slot.doctor_active) { const e=new Error('This appointment time is no longer available.'); e.status=409; throw e; }
      if (!localSlotIsFuture(slot.appointment_date,slot.start_time)) { const e=new Error('Appointments must be in the future.'); e.status=400; throw e; }
      const occupied = db.prepare("SELECT id FROM appointments WHERE availability_id=? AND status IN ('Pending','Confirmed')").get(slotId);
      if (occupied) { const e=new Error('That appointment time was just booked. Please choose another slot.'); e.status=409; throw e; }
      const result = db.prepare(`INSERT INTO appointments(patient_id,doctor_id,availability_id,appointment_date,start_time,end_time,patient_note,status)
       VALUES (?,?,?,?,?,?,?,'Pending')`).run(req.session.user.id,slot.doctor_id,slot.id,slot.appointment_date,slot.start_time,slot.end_time,note);
      return result.lastInsertRowid;
    });
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'That appointment time was just booked. Please choose another slot.' });
    throw error;
  }
  res.status(201).json({ appointment: db.prepare(`${patientAppointments} WHERE a.id=?`).get(appointmentId), message: 'Appointment request received.' });
}));
router.get('/mine', allowRoles('patient'), (req,res) => {
  res.json(db.prepare(`${patientAppointments} WHERE a.patient_id=? ORDER BY a.appointment_date DESC,a.start_time DESC`).all(req.session.user.id));
});
router.get('/:id', (req,res) => {
  const user = req.session.user;
  let row;
  if (user.role === 'patient') row = db.prepare(`${patientAppointments} WHERE a.id=? AND a.patient_id=?`).get(Number(req.params.id),user.id);
  else if (user.role === 'doctor') row = db.prepare(`SELECT a.id,a.appointment_date AS date,a.start_time AS startTime,a.end_time AS endTime,a.status,a.patient_note AS patientNote,u.full_name AS patientName,u.email AS patientEmail,u.phone AS patientPhone,du.full_name AS doctorName,s.name AS specialization,d.id AS doctorId
    FROM appointments a JOIN users u ON u.id=a.patient_id JOIN doctors d ON d.id=a.doctor_id JOIN users du ON du.id=d.user_id JOIN specializations s ON s.id=d.specialization_id WHERE a.id=? AND d.user_id=?`).get(Number(req.params.id),user.id);
  else if (user.role === 'admin') row = db.prepare(`${patientAppointments} WHERE a.id=?`).get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Appointment not found.' });
  res.json(row);
});
router.patch('/:id/cancel', allowRoles('patient'), (req,res) => {
  const result = db.prepare(`UPDATE appointments SET status='Cancelled',updated_at=CURRENT_TIMESTAMP WHERE id=? AND patient_id=? AND status IN ('Pending','Confirmed') AND appointment_date>=date('now','localtime')`).run(Number(req.params.id),req.session.user.id);
  if (!result.changes) return res.status(409).json({ error: 'This appointment can no longer be cancelled.' });
  res.json({ ok:true, message:'Appointment cancelled. The time is available again.' });
});
router.patch('/:id/status', allowRoles('doctor','admin'), (req,res) => {
  const status = req.body.status;
  if (!['Confirmed','Rejected','Completed','Cancelled'].includes(status)) return res.status(400).json({ error:'Choose a valid appointment status.' });
  const appointment = db.prepare('SELECT a.*,d.user_id AS doctor_user_id FROM appointments a JOIN doctors d ON d.id=a.doctor_id WHERE a.id=?').get(Number(req.params.id));
  if (!appointment) return res.status(404).json({ error:'Appointment not found.' });
  if (req.session.user.role==='doctor' && appointment.doctor_user_id!==req.session.user.id) return res.status(403).json({ error:'You can only manage your own appointments.' });
  const allowed = appointment.status==='Pending' ? ['Confirmed','Rejected','Cancelled'] : appointment.status==='Confirmed' ? ['Completed','Cancelled'] : [];
  if (!allowed.includes(status)) return res.status(409).json({ error:`A ${appointment.status.toLowerCase()} appointment cannot be changed to ${status.toLowerCase()}.` });
  db.prepare('UPDATE appointments SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(status,appointment.id);
  res.json({ ok:true, status });
});
module.exports = router;
