const express = require('express');
const bcrypt = require('bcryptjs');
const { db, transaction } = require('../database/db');
const { requireAuth, allowRoles, validEmail, localSlotIsFuture, asyncRoute } = require('../middleware/auth');
const router = express.Router();
router.use(requireAuth, allowRoles('admin'));
const doctorSelect = `SELECT d.id,d.user_id,u.full_name AS name,u.email,u.phone,s.id AS specializationId,s.name AS specialization,d.qualification,d.experience_years AS experience,d.fee_cents AS feeCents,d.bio,d.is_active AS isActive FROM doctors d JOIN users u ON u.id=d.user_id JOIN specializations s ON s.id=d.specialization_id`;
router.get('/stats', (req,res) => {
  const a=db.prepare("SELECT COUNT(*) AS total,SUM(status='Pending') AS pending,SUM(status='Confirmed') AS confirmed,SUM(status='Completed') AS completed,SUM(status='Cancelled') AS cancelled FROM appointments").get();
  res.json({patients:db.prepare("SELECT COUNT(*) n FROM users WHERE role='patient' AND is_active=1").get().n,doctors:db.prepare('SELECT COUNT(*) n FROM doctors WHERE is_active=1').get().n,appointments:a.total,pending:a.pending||0,confirmed:a.confirmed||0,completed:a.completed||0,cancelled:a.cancelled||0});
});
router.get('/doctors', (req,res) => res.json(db.prepare(`${doctorSelect} ORDER BY d.is_active DESC,u.full_name`).all()));
router.post('/doctors', asyncRoute(async (req,res) => {
  const { name,email,phone,specializationId,qualification,experience,fee,bio }=req.body;
  if (typeof name!=='string'||name.trim().length<2||name.trim().length>100) return res.status(400).json({error:'Enter a doctor name between 2 and 100 characters.'});
  if (!validEmail(email)) return res.status(400).json({error:'Enter a valid email address.'});
  if (typeof phone!=='string'||!/^\+?[0-9 ()-]{7,20}$/.test(phone.trim())) return res.status(400).json({error:'Enter a valid phone number.'});
  if (!db.prepare('SELECT id FROM specializations WHERE id=?').get(Number(specializationId))) return res.status(400).json({error:'Choose a valid specialization.'});
  const yrs=Number(experience), feeCents=Math.round(Number(fee)*100);
  if (!Number.isInteger(yrs)||yrs<0||yrs>80||!Number.isSafeInteger(feeCents)||feeCents<0||feeCents>100000000) return res.status(400).json({error:'Enter valid experience and consultation fee values.'});
  if(typeof qualification!=='string'||qualification.trim().length<2||qualification.length>120) return res.status(400).json({error:'Enter the doctor’s qualification.'});
  if(db.prepare('SELECT id FROM users WHERE email=?').get(email.trim())) return res.status(409).json({error:'An account already exists with this email.'});
  const tempPassword=typeof req.body.password==='string'&&req.body.password.length>=8?req.body.password:'Doctor123!';
  const result=transaction(()=>{
    const user=db.prepare("INSERT INTO users(full_name,email,phone,password_hash,role) VALUES (?,?,?,?,'doctor')").run(name.trim(),email.trim().toLowerCase(),phone.trim(),bcrypt.hashSync(tempPassword,12));
    const doctor=db.prepare('INSERT INTO doctors(user_id,specialization_id,qualification,experience_years,fee_cents,bio) VALUES (?,?,?,?,?,?)').run(user.lastInsertRowid,Number(specializationId),qualification.trim(),yrs,feeCents,typeof bio==='string'?bio.trim().slice(0,1000):'');
    return doctor.lastInsertRowid;
  });
  res.status(201).json({doctor:db.prepare(`${doctorSelect} WHERE d.id=?`).get(result),temporaryPassword:tempPassword});
}));
router.patch('/doctors/:id', asyncRoute(async (req,res) => {
  const id=Number(req.params.id), existing=db.prepare('SELECT d.*,u.full_name,u.email,u.phone FROM doctors d JOIN users u ON u.id=d.user_id WHERE d.id=?').get(id);
  if(!existing)return res.status(404).json({error:'Doctor not found.'});
  const b=req.body;
  const name=typeof b.name==='string'?b.name.trim():existing.full_name;
  const email=typeof b.email==='string'?b.email.trim().toLowerCase():existing.email;
  const phone=typeof b.phone==='string'?b.phone.trim():existing.phone;
  const specializationId=b.specializationId===undefined?existing.specialization_id:Number(b.specializationId);
  const qualification=typeof b.qualification==='string'?b.qualification.trim():existing.qualification;
  const exp=b.experience===undefined?existing.experience_years:Number(b.experience);
  const fee=b.fee===undefined?existing.fee_cents/100:Number(b.fee);
  const bio=typeof b.bio==='string'?b.bio.trim().slice(0,1000):existing.bio;
  if(name.length<2||name.length>100||!validEmail(email)||!/^\+?[0-9 ()-]{7,20}$/.test(phone)||!Number.isInteger(exp)||exp<0||exp>80||!Number.isFinite(fee)||fee<0||fee>1000000||qualification.length<2||qualification.length>120||!db.prepare('SELECT id FROM specializations WHERE id=?').get(specializationId))return res.status(400).json({error:'Please check the doctor details and try again.'});
  if(db.prepare('SELECT id FROM users WHERE email=? AND id<>?').get(email,existing.user_id))return res.status(409).json({error:'That email is already in use.'});
  transaction(()=>{db.prepare('UPDATE users SET full_name=?,email=?,phone=? WHERE id=?').run(name,email,phone,existing.user_id);db.prepare('UPDATE doctors SET specialization_id=?,qualification=?,experience_years=?,fee_cents=?,bio=? WHERE id=?').run(specializationId,qualification,exp,Math.round(fee*100),bio,id);});
  res.json(db.prepare(`${doctorSelect} WHERE d.id=?`).get(id));
}));
router.delete('/doctors/:id',(req,res)=>{
  const id=Number(req.params.id);
  const result=db.prepare('UPDATE doctors SET is_active=0 WHERE id=? AND is_active=1').run(id);
  if(!result.changes)return res.status(404).json({error:'Active doctor not found.'});
  res.json({ok:true,message:'Doctor profile deactivated. Appointment history has been preserved.'});
});
router.get('/specializations',(req,res)=>res.json(db.prepare('SELECT s.id,s.name,s.description,COUNT(d.id) AS doctorCount FROM specializations s LEFT JOIN doctors d ON d.specialization_id=s.id AND d.is_active=1 GROUP BY s.id ORDER BY s.name').all()));
router.post('/specializations',(req,res)=>{
  const name=typeof req.body.name==='string'?req.body.name.trim():'';
  if(name.length<2||name.length>60)return res.status(400).json({error:'Specialization name must be 2–60 characters.'});
  try{const info=db.prepare('INSERT INTO specializations(name,description) VALUES (?,?)').run(name,typeof req.body.description==='string'?req.body.description.trim().slice(0,300):'');res.status(201).json(db.prepare('SELECT * FROM specializations WHERE id=?').get(info.lastInsertRowid));}
  catch(e){if(e.code==='SQLITE_CONSTRAINT_UNIQUE')return res.status(409).json({error:'That specialization already exists.'});throw e;}
});
router.delete('/specializations/:id',(req,res)=>{
  try{const result=db.prepare('DELETE FROM specializations WHERE id=?').run(Number(req.params.id));if(!result.changes)return res.status(404).json({error:'Specialization not found.'});res.json({ok:true});}
  catch(e){if(e.code==='SQLITE_CONSTRAINT_FOREIGNKEY')return res.status(409).json({error:'This specialization is assigned to doctors and cannot be removed.'});throw e;}
});
router.get('/appointments',(req,res)=>{
  const status=typeof req.query.status==='string'?req.query.status:'';
  const filters=[],params=[];
  if(['Pending','Confirmed','Cancelled','Rejected','Completed'].includes(status)){filters.push('a.status=?');params.push(status)}
  if(Number.isSafeInteger(Number(req.query.doctorId))&&Number(req.query.doctorId)>0){filters.push('a.doctor_id=?');params.push(Number(req.query.doctorId))}
  if(typeof req.query.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(req.query.date)){filters.push('a.appointment_date=?');params.push(req.query.date)}
  if(typeof req.query.search==='string'&&req.query.search.trim()){filters.push('(p.full_name LIKE ? OR p.email LIKE ? OR du.full_name LIKE ?)');const q=`%${req.query.search.trim().slice(0,80)}%`;params.push(q,q,q)}
  const condition=filters.length?`WHERE ${filters.join(' AND ')}`:'';
  res.json(db.prepare(`SELECT a.id,a.appointment_date AS date,a.start_time AS startTime,a.end_time AS endTime,a.status,a.patient_note AS patientNote,p.full_name AS patientName,p.email AS patientEmail,p.phone AS patientPhone,du.full_name AS doctorName,s.name AS specialization
    FROM appointments a JOIN users p ON p.id=a.patient_id JOIN doctors d ON d.id=a.doctor_id JOIN users du ON du.id=d.user_id JOIN specializations s ON s.id=d.specialization_id ${condition} ORDER BY a.appointment_date DESC,a.start_time DESC`).all(...params));
});
router.get('/patients',(req,res)=>{
  const term=typeof req.query.search==='string'?req.query.search.trim().slice(0,80):'';
  const q=`%${term}%`, filter=term?'AND (u.full_name LIKE ? OR u.email LIKE ?)':'';
  const params=term?[q,q]:[];
  res.json(db.prepare(`SELECT u.id,u.full_name AS fullName,u.email,u.phone,u.is_active AS isActive,u.created_at AS createdAt,COUNT(a.id) AS appointmentCount FROM users u LEFT JOIN appointments a ON a.patient_id=u.id WHERE u.role='patient' ${filter} GROUP BY u.id ORDER BY u.full_name`).all(...params));
});
router.get('/patients/:id',(req,res)=>{
  const patient=db.prepare("SELECT id,full_name AS fullName,email,phone,is_active AS isActive,created_at AS createdAt FROM users WHERE id=? AND role='patient'").get(Number(req.params.id));
  if(!patient)return res.status(404).json({error:'Patient not found.'});
  const appointments=db.prepare(`SELECT a.id,a.appointment_date AS date,a.start_time AS startTime,a.status,du.full_name AS doctorName,s.name AS specialization FROM appointments a JOIN doctors d ON d.id=a.doctor_id JOIN users du ON du.id=d.user_id JOIN specializations s ON s.id=d.specialization_id WHERE a.patient_id=? ORDER BY a.appointment_date DESC,a.start_time DESC`).all(patient.id);
  res.json({patient,appointments});
});
router.patch('/patients/:id/active',(req,res)=>{
  if(typeof req.body.isActive!=='boolean')return res.status(400).json({error:'Choose whether the patient account should be active.'});
  const result=db.prepare("UPDATE users SET is_active=? WHERE id=? AND role='patient'").run(req.body.isActive?1:0,Number(req.params.id));
  if(!result.changes)return res.status(404).json({error:'Patient not found.'});
  res.json({ok:true,isActive:req.body.isActive});
});
router.get('/slots',(req,res)=>{
  const doctorId=Number(req.query.doctorId),where=Number.isSafeInteger(doctorId)&&doctorId>0?'WHERE v.doctor_id=?':'';
  res.json(db.prepare(`SELECT v.id,v.doctor_id AS doctorId,v.appointment_date AS date,v.start_time AS startTime,v.end_time AS endTime,v.is_active AS isActive,u.full_name AS doctorName,a.status AS appointmentStatus,a.id AS appointmentId FROM availability v JOIN doctors d ON d.id=v.doctor_id JOIN users u ON u.id=d.user_id LEFT JOIN appointments a ON a.availability_id=v.id AND a.status IN ('Pending','Confirmed') ${where} ORDER BY v.appointment_date DESC,v.start_time`).all(...(where?[doctorId]:[])));
});
router.post('/slots',(req,res)=>{
  const doctorId=Number(req.body.doctorId),{date,startTime,endTime}=req.body;
  if(!db.prepare('SELECT id FROM doctors WHERE id=? AND is_active=1').get(doctorId))return res.status(400).json({error:'Choose an active doctor.'});
  if(!localSlotIsFuture(date,startTime)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime||'')||endTime<=startTime)return res.status(400).json({error:'Choose a future date and valid time range.'});
  try{const result=db.prepare('INSERT INTO availability(doctor_id,appointment_date,start_time,end_time) VALUES (?,?,?,?)').run(doctorId,date,startTime,endTime);res.status(201).json({id:result.lastInsertRowid})}catch(e){if(e.code==='SQLITE_CONSTRAINT_UNIQUE')return res.status(409).json({error:'That slot already exists.'});throw e}
});
router.delete('/slots/:id',(req,res)=>{
  const id=Number(req.params.id),result=db.prepare("UPDATE availability SET is_active=0 WHERE id=? AND is_active=1 AND NOT EXISTS(SELECT 1 FROM appointments WHERE availability_id=? AND status IN ('Pending','Confirmed'))").run(id,id);
  if(!result.changes)return res.status(409).json({error:'Booked slots cannot be removed; only unused slots can be removed.'});
  res.json({ok:true});
});
module.exports=router;
