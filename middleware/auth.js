const crypto = require('node:crypto');
const { db } = require('../database/db');

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}
function requireAuth(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: 'Please sign in to continue.' });
  const active = db.prepare('SELECT is_active FROM users WHERE id=?').get(req.session.user.id);
  if (!active || !active.is_active) { req.session.destroy(() => {}); return res.status(403).json({ error: 'This account is inactive. Contact the administrator.' }); }
  next();
}
function allowRoles(...roles) {
  return (req, res, next) => {
    if (!req.session.user) return res.status(401).json({ error: 'Please sign in to continue.' });
    const active = db.prepare('SELECT is_active FROM users WHERE id=?').get(req.session.user.id);
    if (!active || !active.is_active) { req.session.destroy(() => {}); return res.status(403).json({ error: 'This account is inactive. Contact the administrator.' }); }
    if (!roles.includes(req.session.user.role)) return res.status(403).json({ error: 'You do not have permission to do that.' });
    next();
  };
}
function csrfToken(req, res, next) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  res.locals.csrfToken = req.session.csrfToken;
  next();
}
function requireCsrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const sent = req.get('x-csrf-token');
  const expected = req.session && req.session.csrfToken;
  if (!sent || !expected || sent.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(expected))) {
    return res.status(403).json({ error: 'Your session has expired. Refresh the page and try again.' });
  }
  next();
}
function validateString(value, label, max = 500) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.trim().length > max) {
    const error = new Error(`${label} is required and must be no longer than ${max} characters.`);
    error.status = 400;
    throw error;
  }
  return value.trim();
}
function validEmail(value) {
  return typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}
function localSlotIsFuture(date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return false;
  const candidate = new Date(`${date}T${time}:00`);
  return !Number.isNaN(candidate.getTime()) && candidate.getTime() > Date.now();
}
function userSafe(user) {
  return user && ({ id: user.id, fullName: user.full_name, email: user.email, phone: user.phone, role: user.role });
}
module.exports = { asyncRoute, requireAuth, allowRoles, csrfToken, requireCsrf, validateString, validEmail, localSlotIsFuture, userSafe };
