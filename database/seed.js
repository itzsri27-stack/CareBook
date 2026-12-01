const bcrypt = require('bcryptjs');
const { db } = require('./db');

const specializations = [
  ['Cardiology', 'Expert care for your heart and circulation.'],
  ['Dermatology', 'Evidence-based care for skin, hair and nails.'],
  ['Pediatrics', 'Thoughtful healthcare for growing families.'],
  ['Orthopedics', 'Mobility, bones, joints and sports medicine.'],
  ['Neurology', 'Specialist care for the brain and nervous system.'],
  ['General Medicine', 'Your trusted first stop for everyday health.'],
  ['Gynecology', 'Compassionate care through every life stage.'],
  ['Ophthalmology', 'Complete care for healthy vision.']
];
for (const [name, description] of specializations) {
  db.prepare('INSERT OR IGNORE INTO specializations(name,description) VALUES (?,?)').run(name, description);
}

const demoUsers = [
  { name: 'Alex Morgan', email: 'patient@carebook.demo', phone: '+1 555 010 2040', password: 'Patient123!', role: 'patient' },
  { name: 'Jordan Lee', email: 'jordan.lee@carebook.demo', phone: '+1 555 010 2043', password: 'Patient123!', role: 'patient' },
  { name: 'Sam Taylor', email: 'sam.taylor@carebook.demo', phone: '+1 555 010 2044', password: 'Patient123!', role: 'patient' },
  { name: 'Maya Chen', email: 'doctor@carebook.demo', phone: '+1 555 010 2041', password: 'Doctor123!', role: 'doctor' },
  { name: 'CareBook Admin', email: 'admin@carebook.demo', phone: '+1 555 010 2042', password: 'Admin123!', role: 'admin' }
];
const insertUser = db.prepare('INSERT OR IGNORE INTO users(full_name,email,phone,password_hash,role) VALUES (@name,@email,@phone,@hash,@role)');
for (const user of demoUsers) {
  insertUser.run({ ...user, hash: bcrypt.hashSync(user.password, 10) });
}
const adminUser = db.prepare("SELECT id FROM users WHERE email='admin@carebook.demo' AND role='admin'").get();
if (adminUser) db.prepare('INSERT OR IGNORE INTO admins(user_id) VALUES (?)').run(adminUser.id);

const doctors = [
  { name: 'Maya Chen', email: 'doctor@carebook.demo', phone: '+1 555 010 2041', specialty: 'Cardiology', qualification: 'MD, FACC', experience: 12, fee: 14500, color: '#e0f0f2', bio: 'Dr. Chen combines advanced cardiac expertise with a calm, collaborative approach to prevention and long-term heart health.' },
  { name: 'Aarav Patel', email: 'aarav.patel@carebook.demo', phone: '+1 555 010 2081', specialty: 'Dermatology', qualification: 'MD, FAAD', experience: 9, fee: 11000, color: '#f5e9df', bio: 'A board-certified dermatologist focused on personalized skin health, clear communication and evidence-led treatment.' },
  { name: 'Sofia Rivera', email: 'sofia.rivera@carebook.demo', phone: '+1 555 010 2082', specialty: 'Pediatrics', qualification: 'MD, FAAP', experience: 14, fee: 12500, color: '#eee7f7', bio: 'Dr. Rivera partners with parents to make every child feel heard, safe and supported at each stage of development.' },
  { name: 'Noah Williams', email: 'noah.williams@carebook.demo', phone: '+1 555 010 2083', specialty: 'Orthopedics', qualification: 'MD, FAAOS', experience: 11, fee: 16000, color: '#e5edf5', bio: 'Specializing in active recovery and joint health, Dr. Williams helps patients move with confidence again.' },
  { name: 'Priya Nair', email: 'priya.nair@carebook.demo', phone: '+1 555 010 2084', specialty: 'Neurology', qualification: 'MD, FAAN', experience: 8, fee: 13500, color: '#f6e5e9', bio: 'Dr. Nair offers thoughtful, unhurried neurological care grounded in the latest research and a whole-person perspective.' },
  { name: 'Ethan Brooks', email: 'ethan.brooks@carebook.demo', phone: '+1 555 010 2085', specialty: 'General Medicine', qualification: 'MD, Internal Medicine', experience: 16, fee: 9500, color: '#e3f1e8', bio: 'A trusted primary care physician with a practical, preventive approach to everyday health and wellness.' },
  { name: 'Amara Okafor', email: 'amara.okafor@carebook.demo', phone: '+1 555 010 2086', specialty: 'Gynecology', qualification: 'MD, FACOG', experience: 10, fee: 13000, color: '#f5e8df', bio: 'Dr. Okafor creates a welcoming space for open conversations and compassionate, comprehensive women’s health.' },
  { name: 'Oliver Kim', email: 'oliver.kim@carebook.demo', phone: '+1 555 010 2087', specialty: 'Ophthalmology', qualification: 'MD, FAAO', experience: 7, fee: 11500, color: '#e5eaf6', bio: 'Dedicated to preserving sight, Dr. Kim brings precision, modern technology and a personal touch to eye care.' }
];
const insertDoctorUser = db.prepare('INSERT OR IGNORE INTO users(full_name,email,phone,password_hash,role) VALUES (?,?,?,? ,\'doctor\')');
const insertDoctor = db.prepare('INSERT OR IGNORE INTO doctors(user_id,specialization_id,qualification,experience_years,fee_cents,bio,color) VALUES (?,?,?,?,?,?,?)');
for (const doctor of doctors) {
  const existing = db.prepare('SELECT id FROM users WHERE email=?').get(doctor.email);
  let userId = existing && existing.id;
  if (userId) db.prepare('UPDATE users SET full_name=?,phone=? WHERE id=?').run(doctor.name,doctor.phone,userId);
  if (!userId) {
    const info = insertDoctorUser.run(doctor.name, doctor.email, doctor.phone, bcrypt.hashSync('Doctor123!', 10));
    userId = info.lastInsertRowid;
  }
  const spec = db.prepare('SELECT id FROM specializations WHERE name=?').get(doctor.specialty);
  insertDoctor.run(userId, spec.id, doctor.qualification, doctor.experience, doctor.fee, doctor.bio, doctor.color);
}

const slots = db.prepare('INSERT OR IGNORE INTO availability(doctor_id,appointment_date,start_time,end_time) VALUES (?,?,?,?)');
const allDoctors = db.prepare('SELECT id FROM doctors WHERE is_active=1').all();
const times = ['09:00','09:45','10:30','11:15','13:00','13:45','14:30','15:15'];
const now = new Date();
const localDate = (date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
for (let offset = 0; offset < 35; offset++) {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  if ([0, 6].includes(date.getDay())) continue;
  for (const doctor of allDoctors) {
    for (const time of times) {
      const hour = Number(time.slice(0,2));
      const minute = Number(time.slice(3));
      const endMinutes = hour * 60 + minute + 30;
      const end = `${String(Math.floor(endMinutes/60)).padStart(2,'0')}:${String(endMinutes%60).padStart(2,'0')}`;
      slots.run(doctor.id, localDate(date), time, end);
    }
  }
}

module.exports = { demoUsers };
