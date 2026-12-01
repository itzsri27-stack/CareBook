(() => {
  const accounts = {
    patient: { title: 'Patient / User portal', name: 'Alex Morgan', email: 'patient@carebook.demo', password: 'Patient123!' },
    doctor: { title: 'Doctor portal', name: 'Dr. Maya Chen', email: 'doctor@carebook.demo', password: 'Doctor123!' },
    admin: { title: 'Administrator portal', name: 'CareBook Admin', email: 'admin@carebook.demo', password: 'Admin123!' }
  };
  const info = {
    patient: { eyebrow: 'PATIENT ACCESS', heading: 'Book and manage your care.', desc: 'Use the patient portal to find a doctor, request an available appointment, check its status and cancel a visit if plans change.', items: ['Search and filter the doctor directory.', 'Choose an open date and time.', 'Review upcoming visits and appointment history.'] },
    doctor: { eyebrow: 'DOCTOR WORKSPACE', heading: 'Manage your clinic schedule.', desc: 'The doctor portal is for reviewing patient requests and keeping appointment availability up to date.', items: ['View appointments and patient details.', 'Approve or reject new requests.', 'Add or remove available time slots.'] },
    admin: { eyebrow: 'ADMIN ACCESS', heading: 'Manage the CareBook system.', desc: 'The administrator portal is for managing the doctor directory, specialties and clinic-wide appointments. Patient accounts cannot open these tools.', items: ['Review patient, doctor and appointment totals.', 'Add, edit or deactivate doctor profiles.', 'Manage specialties and appointment statuses.'] }
  };
  const nav = document.querySelector('#main-nav');
  const footer = document.querySelector('.footer-links');
  [['patient-access','Patient portal'],['doctor-access','Doctor portal']].forEach(([route,label])=>{
    if(nav&&!nav.querySelector(`[href="#${route}"]`))nav.insertAdjacentHTML('beforeend',`<a href="#${route}" data-nav="${route}">${label}</a>`);
    if(footer&&!footer.querySelector(`[href="#${route}"]`))footer.insertAdjacentHTML('beforeend',`<a href="#${route}">${label}</a>`);
  });
  if(footer&&!footer.querySelector('[href="#admin"]'))footer.insertAdjacentHTML('beforeend','<a href="#admin">Admin portal</a>');
  window.renderAccessPortal = (role) => {
    const userRole = accounts[role] ? role : 'patient';
    const account = accounts[userRole];
    const content = info[userRole];
    const root = document.querySelector('#app');
    root.innerHTML = `<section class="portal-page"><div class="portal-card"><div class="eyebrow">${content.eyebrow} · STUDENT PROJECT</div><h1>${content.heading}</h1><p class="portal-description">${content.desc}</p><div class="portal-checklist">${content.items.map((item,index)=>`<div class="portal-item"><span>${String(index+1).padStart(2,'0')}</span><p>${item}</p></div>`).join('')}</div><div class="portal-demo"><div class="portal-demo-title">Demo account for testing</div><div class="portal-demo-row"><span>Name</span><strong>${account.name}</strong></div><div class="portal-demo-row"><span>Email</span><strong>${account.email}</strong></div><div class="portal-demo-row"><span>Password</span><strong>${account.password}</strong></div><p class="portal-demo-note">Sample login only. This project uses fictional academic-demo data.</p></div><div class="portal-actions"><button class="btn btn-primary" data-portal-login="${userRole}">Sign in to ${userRole==='admin'?'admin':userRole==='doctor'?'doctor':'patient'} portal ↗</button>${userRole==='patient'?'<button class="btn btn-outline" data-action="register">Create a patient account</button>':''}</div><a class="portal-back" href="#home">← Back to CareBook home</a></div></section>`;
  };
})();
