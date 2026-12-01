const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'carebook-smoke-'));
const dbFile = path.join(temp, 'carebook.sqlite');
const origin = 'http://127.0.0.1';
let child;
let passed = 0;
const check = (condition, message) => { assert.ok(condition, message); passed++; console.log(`✓ ${message}`); };
async function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolve(port)); });
  });
}
async function waitReady(base) {
  for (let i = 0; i < 50; i++) {
    try { const response = await fetch(`${base}/api/health`); if (response.ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error('Temporary test server did not become ready.');
}
function client(base) {
  let cookie = '';
  let csrf = '';
  return {
    async request(route, method = 'GET', body) {
      const headers = {};
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrf) headers['X-CSRF-Token'] = csrf;
      if (cookie) headers.Cookie = cookie;
      const response = await fetch(`${base}${route}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      const setCookie = response.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0];
      const data = await response.json().catch(() => ({}));
      return { status: response.status, data };
    },
    async token() { const r = await this.request('/api/auth/session'); csrf = r.data.csrfToken; return r; },
    setCsrf(value) { csrf = value; },
    async login(email, password, expectedRole) { await this.token(); const body={email,password}; if(expectedRole)body.expectedRole=expectedRole; const r = await this.request('/api/auth/login','POST',body); if (r.data.csrfToken) csrf=r.data.csrfToken; return r; }
  };
}
(async () => {
  const port = await freePort(); const base = `${origin}:${port}`;
  child = spawn(process.execPath, ['server.js'], { cwd:root, env:{...process.env,PORT:String(port),DATABASE_FILE:dbFile,DATA_DIR:temp,SESSION_SECRET:'smoke-test-secret-0123456789-abcdef',SESSION_COOKIE_SECURE:'false',SESSION_COOKIE_SAMESITE:'lax',NODE_ENV:'test'}, stdio:['ignore','pipe','pipe'] });
  let logs=''; child.stdout.on('data',d=>logs+=d); child.stderr.on('data',d=>logs+=d);
  await waitReady(base);
  const pages=['index.html','about.html','contact.html','access.html','register.html','login.html','user-dashboard.html','doctors.html','doctor-details.html','book-appointment.html','my-appointments.html','profile.html','doctor-login.html','doctor-dashboard.html','admin-login.html','admin-dashboard.html','manage-doctors.html','add-doctor.html','edit-doctor.html','manage-patients.html','manage-appointments.html','manage-slots.html'];
  for(const page of pages){const response=await fetch(`${base}/${page}`);const html=await response.text();check(response.status===200&&(page==='access.html'?html.includes('data-page=\"access\"'):html.includes(`data-page=\"${page.replace('.html','')}\"`)),`standalone ${page} page serves with a distinct page identity`)}
  const accessPage=await (await fetch(`${base}/access.html`)).text();
  check(accessPage.includes('/login.html')&&accessPage.includes('/doctor-login.html')&&accessPage.includes('/admin-login.html'),'portal selection page links to distinct patient, doctor, and admin login pages');
  const patient=client(base), doctor=client(base), admin=client(base);
  const directory=await patient.request('/api/doctors');
  check(directory.status===200&&directory.data.length>=8,'seeded doctor directory loads');
  const search=await patient.request('/api/doctors?search=Maya');
  check(search.status===200&&search.data.some(d=>d.name==='Maya Chen'),'doctor name search works');
  const specs=await patient.request('/api/doctors/specializations');
  const cardio=specs.data.find(s=>s.name==='Cardiology');
  const filtered=await patient.request(`/api/doctors?specialization=${cardio.id}`);
  check(filtered.status===200&&filtered.data.every(d=>d.specialization==='Cardiology'),'specialization filtering works');
  const denied=await patient.request('/api/admin/stats');
  check(denied.status===401,'protected admin endpoint rejects signed-out user');
  const register=await patient.token();
  const newPatient=await patient.request('/api/auth/register','POST',{fullName:'Smoke Test Patient',email:'smoke.patient@carebook.test',phone:'+1 555 010 8801',password:'SmokePatient123!'});
  if(newPatient.data.csrfToken)patient.setCsrf(newPatient.data.csrfToken);
  check(newPatient.status===200&&newPatient.data.user.role==='patient','patient registration creates a patient account');
  const forbidden=await patient.request('/api/admin/stats');
  check(forbidden.status===403,'role-based access denies admin dashboard to a patient');
  const maya=directory.data.find(d=>d.name==='Maya Chen');
  const slotList=await patient.request(`/api/availability/doctor/${maya.id}`);
  check(slotList.status===200&&slotList.data.length>0,'future available appointment slots are listed');
  const slot=slotList.data[0];
  const book=await patient.request('/api/appointments','POST',{availabilityId:slot.id,patientNote:'Routine smoke-test visit'});
  check(book.status===201&&book.data.appointment.status==='Pending',`patient can book a future slot and receives a pending appointment (HTTP ${book.status}: ${book.data.error||''})`);
  const duplicate=await patient.request('/api/appointments','POST',{availabilityId:slot.id,patientNote:''});
  check(duplicate.status===409,'duplicate booking of an occupied slot is rejected');
  const wrongPortal=await patient.login('smoke.patient@carebook.test','SmokePatient123!','admin');
  check(wrongPortal.status===403,'patient credentials are refused by the administrator portal');
  const patientLogin=await patient.login('smoke.patient@carebook.test','SmokePatient123!','patient');
  check(patientLogin.status===200&&patientLogin.data.user.role==='patient','registered patient can log in securely');
  const profile=await patient.request('/api/auth/profile');
  check(profile.status===200&&profile.data.fullName==='Smoke Test Patient','patient can view only their own profile');
  const profileEdit=await patient.request('/api/auth/profile','PATCH',{fullName:'Smoke Test Patient',phone:'+1 555 010 8899'});
  check(profileEdit.status===200&&profileEdit.data.phone==='+1 555 010 8899','patient can update name and phone through the profile API');
  const passwordChange=await patient.request('/api/auth/password','PATCH',{currentPassword:'SmokePatient123!',newPassword:'SmokePatient456!'});
  check(passwordChange.status===200,'patient can securely change password after current-password verification');
  const doctorWrongPortal=await doctor.login('doctor@carebook.demo','Doctor123!','patient');
  check(doctorWrongPortal.status===403,'doctor credentials are refused by the patient portal');
  const doctorLogin=await doctor.login('doctor@carebook.demo','Doctor123!','doctor');
  check(doctorLogin.status===200&&doctorLogin.data.user.role==='doctor','seeded doctor can log in');
  const docAppointments=await doctor.request(`/api/doctors/${maya.id}/appointments`);
  const created=docAppointments.data.find(a=>a.patientEmail==='smoke.patient@carebook.test');
  check(docAppointments.status===200&&!!created,'doctor sees their appointment and associated patient details');
  const confirm=await doctor.request(`/api/appointments/${created.id}/status`,'PATCH',{status:'Confirmed'});
  check(confirm.status===200&&confirm.data.status==='Confirmed','doctor approves a pending appointment');
  const cancel=await patient.request(`/api/appointments/${created.id}/cancel`,'PATCH',{});
  check(cancel.status===200,'patient cancels a future appointment');
  const released=await patient.request(`/api/availability/doctor/${maya.id}`);
  check(released.data.some(s=>s.id===slot.id),'cancellation releases the appointment slot');
  const second=await patient.request('/api/appointments','POST',{availabilityId:slot.id,patientNote:''});
  check(second.status===201,'released slot can be booked again');
  const nextAppointments=await doctor.request(`/api/doctors/${maya.id}/appointments`);
  const secondAppt=nextAppointments.data.find(a=>a.patientEmail==='smoke.patient@carebook.test'&&a.status==='Pending');
  await doctor.request(`/api/appointments/${secondAppt.id}/status`,'PATCH',{status:'Confirmed'});
  const done=await doctor.request(`/api/appointments/${secondAppt.id}/status`,'PATCH',{status:'Completed'});
  check(done.status===200&&done.data.status==='Completed','doctor marks a confirmed appointment completed');
  const adminLogin=await admin.login('admin@carebook.demo','Admin123!','admin');
  check(adminLogin.status===200&&adminLogin.data.user.role==='admin','seeded administrator can log in');
  const stats=await admin.request('/api/admin/stats');
  check(stats.status===200&&stats.data.patients>=4&&stats.data.doctors>=8&&stats.data.appointments>=2&&'confirmed' in stats.data&&'completed' in stats.data,'admin dashboard statistics return live database counts for appointment statuses');
  const patients=await admin.request('/api/admin/patients?search=Smoke');
  check(patients.status===200&&patients.data.some(p=>p.email==='smoke.patient@carebook.test'),'administrator can search real patient records');
  const patientRecord=patients.data.find(p=>p.email==='smoke.patient@carebook.test');
  const patientDetails=await admin.request(`/api/admin/patients/${patientRecord.id}`);
  check(patientDetails.status===200&&patientDetails.data.appointments.length>=1,'administrator can view a patient appointment history');
  const deactivatePatient=await admin.request(`/api/admin/patients/${patientRecord.id}/active`,'PATCH',{isActive:false});
  check(deactivatePatient.status===200&&deactivatePatient.data.isActive===false,'administrator can deactivate a patient account');
  const disabledPatient=await client(base).login('smoke.patient@carebook.test','SmokePatient456!','patient');
  check(disabledPatient.status===403,'deactivated patient is blocked from signing in');
  await admin.request(`/api/admin/patients/${patientRecord.id}/active`,'PATCH',{isActive:true});
  const filteredAppointments=await admin.request('/api/admin/appointments?search=smoke.patient');
  check(filteredAppointments.status===200&&filteredAppointments.data.every(a=>a.patientEmail.includes('smoke.patient')),'administrator can search/filter appointment rows');
  const adminSlots=await admin.request('/api/admin/slots');
  check(adminSlots.status===200&&adminSlots.data.length>0&&'appointmentStatus' in adminSlots.data[0],'administrator can view time slots with booking status information');
  const future=new Date(Date.now()+45*86400000); const date=`${future.getFullYear()}-${String(future.getMonth()+1).padStart(2,'0')}-${String(future.getDate()).padStart(2,'0')}`;
  const addSlot=await doctor.request('/api/availability','POST',{date,startTime:'16:30',endTime:'17:00'});
  check(addSlot.status===201,'doctor adds a future available time slot');
  const removeSlot=await doctor.request(`/api/availability/${addSlot.data.id}`,'DELETE');
  check(removeSlot.status===200,'doctor removes an unbooked available slot');
  const adminAddSlot=await admin.request('/api/admin/slots','POST',{doctorId:maya.id,date,startTime:'17:30',endTime:'18:00'});
  check(adminAddSlot.status===201,'administrator adds a doctor time slot');
  const adminRemoveSlot=await admin.request(`/api/admin/slots/${adminAddSlot.data.id}`,'DELETE');
  check(adminRemoveSlot.status===200,'administrator removes an unused time slot');
  const newSpec=await admin.request('/api/admin/specializations','POST',{name:'Smoke Specialty',description:'Temporary test category'});
  check(newSpec.status===201,'administrator adds a specialization');
  const addDoctor=await admin.request('/api/admin/doctors','POST',{name:'Smoke Test Doctor',email:'smoke.doctor@carebook.test',phone:'+1 555 010 8802',specializationId:newSpec.data.id,qualification:'MD Test',experience:2,fee:50,bio:'Temporary test profile',password:'SmokeDoctor123!'});
  check(addDoctor.status===201,'administrator creates a doctor account');
  const editDoctor=await admin.request(`/api/admin/doctors/${addDoctor.data.doctor.id}`,'PATCH',{name:'Smoke Test Doctor Edited'});
  check(editDoctor.status===200&&editDoctor.data.name==='Smoke Test Doctor Edited','administrator edits a doctor profile');
  const disable=await admin.request(`/api/admin/doctors/${addDoctor.data.doctor.id}`,'DELETE');
  check(disable.status===200,'administrator deactivates a doctor without deleting its history');
  const unusedSpec=await admin.request('/api/admin/specializations','POST',{name:'Unused Smoke Specialty',description:'Temporary unused test category'});
  check(unusedSpec.status===201,'administrator creates a second test specialization');
  const removeSpec=await admin.request(`/api/admin/specializations/${unusedSpec.data.id}`,'DELETE');
  check(removeSpec.status===200,'administrator removes an unused specialization');
  const apptAdmin=await admin.request('/api/admin/appointments');
  check(apptAdmin.status===200&&apptAdmin.data.length>=2,'administrator views all appointments');
  const logout=await patient.request('/api/auth/logout','POST',{});
  check(logout.status===200,'patient can log out and invalidate their session');
  console.log(`\n${passed} integration checks passed.`);
  child.kill('SIGTERM');
  fs.rmSync(temp,{recursive:true,force:true});
})().catch(error=>{
  console.error('\nSmoke test failed:',error.message);
  if(child){child.kill('SIGTERM'); child.stderr?.once('end',()=>{});}
  fs.rmSync(temp,{recursive:true,force:true});
  process.exitCode=1;
});
