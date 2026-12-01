require('dotenv').config();
const path = require('node:path');
const fs = require('node:fs');
const express = require('express');
const session = require('express-session');
const SQLiteStore = require('./database/session-store');
const helmet = require('helmet');
const { db } = require('./database/db');
const { demoUsers } = require('./database/seed');
const { csrfToken, requireCsrf } = require('./middleware/auth');

const app = express();
const port = Number(process.env.PORT) || 3000;
// Production fallback is random per process; set SESSION_SECRET to keep sessions valid across restarts.
const sessionSecret = process.env.SESSION_SECRET || (process.env.NODE_ENV === 'production'
  ? require('node:crypto').randomBytes(48).toString('hex')
  : 'dev-only-change-this-secret-to-a-random-value-before-deploying');
const dataDir = process.env.DATA_DIR || path.join(__dirname, 'database');
fs.mkdirSync(dataDir, { recursive: true });
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc:["'self'"], styleSrc:["'self'","'unsafe-inline'","https://fonts.googleapis.com"], fontSrc:["'self'","https://fonts.gstatic.com","data:"], imgSrc:["'self'","data:"], scriptSrc:["'self'"], connectSrc:["'self'"], objectSrc:["'none'"], upgradeInsecureRequests:null } } }));
app.use(express.json({ limit:'30kb' }));
app.use(express.urlencoded({ extended:false, limit:'30kb' }));
app.use(session({
  name:'carebook.sid', secret:sessionSecret,
  resave:false, saveUninitialized:false, store:new SQLiteStore({ filename:path.join(dataDir,'sessions-v2.sqlite') }),
  cookie:{ httpOnly:true, sameSite:process.env.SESSION_COOKIE_SAMESITE || 'none', secure:process.env.SESSION_COOKIE_SECURE !== 'false', maxAge:1000*60*60*12 }
}));
app.get('/api/health',(req,res)=>res.json({ok:true,service:'CareBook'}));
app.use('/api/auth',require('./routes/auth'));
app.get('/api/csrf',csrfToken,(req,res)=>res.json({csrfToken:res.locals.csrfToken}));
app.use('/api/doctors',require('./routes/doctors'));
app.use('/api/availability',requireCsrf,require('./routes/availability'));
app.use('/api/appointments',requireCsrf,require('./routes/appointments'));
app.use('/api/admin',requireCsrf,require('./routes/admin'));
app.use('/api', (req,res)=>res.status(404).json({error:'API endpoint not found.'}));
app.use(express.static(path.join(__dirname,'public'),{ extensions:['html'], maxAge:process.env.NODE_ENV==='production'?'1h':0 }));
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
app.use((error,req,res,next)=>{
  if(res.headersSent)return next(error);
  const status=error.status||500;
  if(status>=500)console.error(error);
  res.status(status).json({error:status>=500?'Something went wrong. Please try again.':error.message});
});
app.listen(port,'0.0.0.0',()=>{
  console.log(`CareBook listening on http://0.0.0.0:${port}`);
  if(process.env.NODE_ENV!=='production')console.log('Demo logins: patient@carebook.demo / Patient123! | doctor@carebook.demo / Doctor123! | admin@carebook.demo / Admin123!');
});
module.exports=app;
