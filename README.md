# CareBook — Doctor Appointment Booking System

CareBook is a full-stack academic project for discovering doctors and managing appointments. It uses separate HTML5 pages, CSS3 and vanilla JavaScript in the browser; Node.js and Express.js for the REST API; SQLite for persistent application data; bcryptjs for password hashing; and SQLite-backed express-session for login sessions. No frontend framework is used.

## Student project overview

**Project title:** Doctor Appointment Booking System (CareBook)  
**Project type:** Full-stack web application  
**Main technologies:** HTML, CSS, JavaScript and Node.js (with Express.js and SQLite as supporting technologies)

### Project objective

The objective is to make it easier for a patient to find a doctor, choose an available date and time, and track an appointment. The same system gives doctors tools to manage their schedule and gives an administrator tools to maintain doctor profiles and review clinic appointments. It is an academic demonstration; the seeded users and clinical information are sample data, not a real healthcare service.

### Main modules

| Module | What it demonstrates |
| --- | --- |
| Patient | Create an account, sign in, search doctors, book or cancel a time, and review appointment history. |
| Doctor | Review patient requests, approve or reject appointments, mark confirmed visits completed, and manage open time slots. |
| Administrator | View basic clinic statistics, add or edit doctor profiles, manage specializations, and review appointments. |
| Booking API and database | Validate future slots, prevent duplicate active bookings, and release a slot when an appointment is cancelled. |

### Separate multi-page portals

The application is served as independent HTML pages, not a one-page hash router. Public pages are `index.html`, `about.html` and `contact.html`. Patient pages are `register.html`, `login.html`, `user-dashboard.html`, `doctors.html`, `doctor-details.html`, `book-appointment.html`, `my-appointments.html` and `profile.html`. Doctor pages are `doctor-login.html` and `doctor-dashboard.html`. Administrator pages are `admin-login.html`, `admin-dashboard.html`, `manage-doctors.html`, `add-doctor.html`, `edit-doctor.html`, `manage-patients.html`, `manage-appointments.html` and `manage-slots.html`. The administrator portal has its own dark sidebar and management-focused dashboard; the patient and doctor workspaces use separate light clinic navigation. Express checks roles and protects APIs independently of the page navigation.

### Simple presentation flow

For a classroom demonstration, start with the landing page and show doctor search and a specialization filter. Use the Patient portal to request a future appointment, then the Doctor portal to approve or reject the request, and finish at the Admin portal to review clinic records and manage doctor profiles. The three demonstration logins are listed below. For a fresh test run, `npm test` exercises the key flows, including rejecting wrong-role portal sign-ins, against a temporary database and removes it afterward.

### Short explanation for a project review

The browser interface is built with HTML, CSS and plain JavaScript. It calls REST endpoints served by Express. The Express routes check the logged-in user's role and validate submitted values. SQLite stores users, doctors, specializations, availability and appointments. Passwords are hashed with bcrypt, sessions are stored in SQLite, and a database uniqueness rule plus a transaction prevents the same active appointment time from being booked twice.

### Submission checklist

- [ ] Replace demo data or passwords only if the course instructor asks for it; do not use real patient data.
- [ ] Follow the installation steps and confirm that `npm start` opens the application locally.
- [ ] Run `npm test` and `npm run check` before submitting.
- [ ] Push the source code to the GitHub repository required by your course and paste that repository URL in the course-provided Excel sheet.
- [ ] Include the README and demonstration credentials in the GitHub repository. Keep real secrets in `.env`, which is intentionally excluded from Git.

## Requirements and quick start

- Node.js 18.18 or newer and npm 10.x (the project pins `npm@10.8.2`).
- From this folder run:

```bash
npm install
cp .env.example .env
```

Edit `.env` before running. Generate a strong session secret, for example with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. For local plain HTTP, keep `SESSION_COOKIE_SECURE=false` and `SESSION_COOKIE_SAMESITE=lax`. Start the app with:

```bash
npm start
```

Open `http://localhost:3000`. The SQLite schema and sample data are created automatically on first startup. The default application database is `database/doctor_appointment.db` (override with `DATABASE_FILE`). `npm run dev` uses Node's watch mode. `npm run check` runs syntax checks for the application JavaScript, and `npm test` runs API integration checks against a temporary SQLite database that is removed after testing.

## Demonstration accounts

All seeded accounts are available immediately after startup. These credentials are for local classroom demonstration only; replace passwords and session secrets before using a real deployment.

| Role | Email | Password |
| --- | --- | --- |
| Patient | `patient@carebook.demo` | `Patient123!` |
| Patient demo 2 | `jordan.lee@carebook.demo` | `Patient123!` |
| Patient demo 3 | `sam.taylor@carebook.demo` | `Patient123!` |
| Doctor | `doctor@carebook.demo` | `Doctor123!` |
| Administrator | `admin@carebook.demo` | `Admin123!` |

Select the matching portal before signing in. For example, the patient account is rejected from the Admin portal even when its email and password are correct; admin APIs are also protected independently on the server.

The directory includes additional demo doctors. Their default password is `Doctor123!`; only the seeded cardiologist account above is needed for the doctor dashboard demonstration. New doctors added by the admin are created with the supplied initial password or the documented default shown on creation.

## Architecture

- `server.js` loads environment settings, configures security headers, JSON parsing, persistent sessions and static hosting, mounts REST routers, reports health at `/api/health` and serves each independent HTML page from `public/`.
- `database/db.js` creates the SQLite schema, enables foreign keys, WAL and a busy timeout. `database/seed.js` inserts specializations, demonstration users/doctors and future availability.
- `middleware/auth.js` contains role guards, CSRF checking, validation helpers and safe user serialization.
- `routes/auth.js`, `doctors.js`, `availability.js`, `appointments.js` and `admin.js` implement the REST API. `public/js/pages.js` calls these routes for the multi-page interface; `public/css/multipage.css` contains the separate patient and admin layouts.
- User passwords are salted bcrypt hashes. Session records are stored in SQLite in `database/sessions-v2.sqlite` using the project's `better-sqlite3`-backed Express session store; application data lives by default in `database/doctor_appointment.db`.

### Booking integrity

Booking runs in a SQLite `BEGIN IMMEDIATE` transaction. The server checks the requested slot still exists, is active and future-dated, verifies it is not already occupied, and writes the appointment. The partial unique index `one_active_booking_per_slot` enforces one Pending or Confirmed appointment per doctor/date/start time even under concurrent requests. Cancelled and Rejected appointments do not hold a slot; past dates/times are rejected by server validation. Cancellation and status changes are restricted to valid roles and transitions. SQLite foreign keys preserve appointment history; admin doctor removal deactivates the profile rather than deleting a doctor that has historical appointments.

### Security and environment

Copy `.env.example` to `.env`. `SESSION_SECRET` should be a unique random value with at least 32 random bytes. `.env` and database files are git-ignored. Public HTTPS Preview sessions use `SameSite=None; Secure` by default. Local HTTP development must set `SESSION_COOKIE_SECURE=false` and `SESSION_COOKIE_SAMESITE=lax` in `.env`. Never publish demo credentials or the default development fallback secret to a real public deployment. Login/register attempts are rate limited; writes require a session-bound CSRF token; passwords are never stored in plaintext.

## Main API endpoints

- `GET /api/health`, `GET /api/auth/session`, `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`
- `GET /api/doctors`, `GET /api/doctors/specializations`, `GET /api/doctors/:id`, `GET /api/doctors/:id/appointments`
- `GET /api/availability/doctor/:id`, `GET /api/availability/mine`, `POST /api/availability`, `DELETE /api/availability/:id`
- `POST /api/appointments`, `GET /api/appointments/mine`, `GET /api/appointments/:id`, `PATCH /api/appointments/:id/cancel`, `PATCH /api/appointments/:id/status`
- Admin APIs under `/api/admin`: statistics, doctor CRUD/deactivation, specialization management, and appointment list/status management.

Mutating APIs require the `X-CSRF-Token` returned by `GET /api/auth/session` (or the login/registration response). Role-protected endpoints return HTTP 401 when signed out and HTTP 403 when the account role is not allowed.

## Database tables

`users` stores hashed credentials, roles and patient activation state; `admins` links administrator accounts; `doctors` stores professional profiles and fees; `specializations` stores searchable categories; `availability` stores date-specific time slots; and `appointments` stores patient/doctor/slot references, notes and appointment status. The schema is created by the server, with a small migration for existing user tables. To reset demo data, stop the application and delete `database/doctor_appointment.db*` and session database files, then restart.

## Project tree

```text
carebook/
├── config/                  # deployment/configuration extension point
├── controllers/             # controller extension point; route handlers are grouped by resource
├── database/                # SQLite schema, seeding, application and session DBs
├── middleware/              # authentication, roles, CSRF and validation
├── public/
│   ├── css/multipage.css    # responsive public, patient and admin themes
│   ├── js/pages.js          # vanilla JavaScript behavior for standalone pages
│   ├── index.html           # public home page
│   ├── login.html           # patient sign-in
│   ├── user-dashboard.html  # patient portal dashboard
│   ├── admin-login.html     # separate administrator sign-in
│   ├── admin-dashboard.html # separate administrator workspace
│   └── ...                  # other public, patient and admin HTML pages
├── routes/                  # REST API endpoints by resource
├── views/                   # static shell currently served from public/
├── .env.example
├── package.json
├── server.js
└── README.md
```

`config/`, `controllers/`, `views/` and `public/images/` are reserved organizational extension points; this implementation keeps route-specific controller logic with its Express router and serves one accessible HTML shell because the UI is rendered by vanilla JavaScript.
