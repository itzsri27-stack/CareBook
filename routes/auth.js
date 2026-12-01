const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { db } = require('../database/db');
const { csrfToken, requireCsrf, requireAuth, allowRoles, validEmail, userSafe, asyncRoute } = require('../middleware/auth');
const router = express.Router();
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many sign-in attempts. Please try again in a few minutes.' } });

router.get('/session', csrfToken, (req, res) => res.json({ user: userSafe(req.session.user), csrfToken: res.locals.csrfToken }));
router.post('/register', authLimiter, requireCsrf, asyncRoute(async (req, res) => {
  const name = typeof req.body.fullName === 'string' ? req.body.fullName.trim() : '';
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const phone = typeof req.body.phone === 'string' ? req.body.phone.trim() : '';
  const password = req.body.password;
  if (name.length < 2 || name.length > 100) return res.status(400).json({ error: 'Enter your full name (2–100 characters).' });
  if (!validEmail(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (!/^\+?[0-9 ()-]{7,20}$/.test(phone)) return res.status(400).json({ error: 'Enter a valid phone number.' });
  if (typeof password !== 'string' || password.length < 8 || password.length > 72) return res.status(400).json({ error: 'Use a password between 8 and 72 characters.' });
  if (db.prepare('SELECT id FROM users WHERE email=?').get(email)) return res.status(409).json({ error: 'An account already exists with this email.' });
  const result = db.prepare('INSERT INTO users(full_name,email,phone,password_hash,role) VALUES (?,?,?,?,\'patient\')')
    .run(name, email, phone, await bcrypt.hash(password, 12));
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(result.lastInsertRowid);
  req.session.regenerate((error) => {
    if (error) return res.status(500).json({ error: 'Could not create your secure session.' });
    req.session.user = user;
    req.session.csrfToken = require('node:crypto').randomBytes(32).toString('hex');
    res.json({ user: userSafe(user), csrfToken: req.session.csrfToken });
  });
}));
router.post('/login', authLimiter, requireCsrf, asyncRoute(async (req, res) => {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = req.body.password;
  const expectedRole = req.body.expectedRole;
  if (expectedRole !== undefined && !['patient', 'doctor', 'admin'].includes(expectedRole)) return res.status(400).json({ error: 'Choose a valid access portal.' });
  if (!validEmail(email) || typeof password !== 'string' || password.length > 72) return res.status(400).json({ error: 'Enter a valid email and password.' });
  const user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!user || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: 'Email or password is incorrect.' });
  if (!user.is_active) return res.status(403).json({ error: 'This account is inactive. Contact the administrator.' });
  if (expectedRole && user.role !== expectedRole) return res.status(403).json({ error: `This account does not have ${expectedRole} portal access. Choose the correct portal and try again.` });
  if (user.role === 'doctor' && !db.prepare('SELECT id FROM doctors WHERE user_id=? AND is_active=1').get(user.id)) return res.status(403).json({ error: 'This doctor account is not active.' });
  req.session.regenerate((error) => {
    if (error) return res.status(500).json({ error: 'Could not create your secure session.' });
    req.session.user = user;
    req.session.csrfToken = require('node:crypto').randomBytes(32).toString('hex');
    res.json({ user: userSafe(user), csrfToken: req.session.csrfToken });
  });
}));
router.get('/profile', requireAuth, allowRoles('patient'), (req,res) => {
  const user = db.prepare('SELECT id,full_name AS fullName,email,phone,created_at AS createdAt FROM users WHERE id=? AND role=\'patient\'').get(req.session.user.id);
  if (!user) return res.status(404).json({ error: 'Patient profile not found.' });
  res.json(user);
});
router.patch('/profile', requireCsrf, requireAuth, allowRoles('patient'), (req,res) => {
  const name = typeof req.body.fullName === 'string' ? req.body.fullName.trim() : '';
  const phone = typeof req.body.phone === 'string' ? req.body.phone.trim() : '';
  if (name.length < 2 || name.length > 100) return res.status(400).json({ error: 'Enter your full name (2–100 characters).' });
  if (!/^\+?[0-9 ()-]{7,20}$/.test(phone)) return res.status(400).json({ error: 'Enter a valid phone number.' });
  db.prepare('UPDATE users SET full_name=?,phone=? WHERE id=? AND role=\'patient\'').run(name,phone,req.session.user.id);
  req.session.user = db.prepare('SELECT * FROM users WHERE id=?').get(req.session.user.id);
  res.json({ fullName:name,phone });
});
router.patch('/password', requireCsrf, requireAuth, allowRoles('patient'), asyncRoute(async (req,res) => {
  const { currentPassword,newPassword } = req.body;
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 72) return res.status(400).json({ error: 'Enter your current password and a new password of 8–72 characters.' });
  const user = db.prepare('SELECT password_hash FROM users WHERE id=?').get(req.session.user.id);
  if (!user || !(await bcrypt.compare(currentPassword,user.password_hash))) return res.status(403).json({ error: 'Current password is incorrect.' });
  db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(await bcrypt.hash(newPassword,12),req.session.user.id);
  res.json({ ok:true });
}));
router.post('/logout', requireCsrf, (req, res) => {
  req.session.destroy((error) => {
    if (error) return res.status(500).json({ error: 'Could not end your session.' });
    res.clearCookie('carebook.sid', { path: '/', sameSite: process.env.SESSION_COOKIE_SAMESITE || 'none', secure: process.env.SESSION_COOKIE_SECURE !== 'false' });
    res.json({ ok: true });
  });
});
module.exports = router;
