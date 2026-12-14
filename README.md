# PeopleDesk HRMS

PeopleDesk is a full-stack Human Resource Management System (HRMS) developed to simplify and manage essential HR operations through a centralized web application.

The application provides modules for employee management, attendance tracking, leave management, payroll processing, employee onboarding, and reporting. It supports role-based access for HR Administrators, HR Executives, and Employees.

## Live Application

**Project Name:** PeopleDesk HRMS

**Live Application:** https://peopledesk-demo-1bac.onrender.com/login

**GitHub Repository:** https://github.com/PES2UG23CS451/Human-Resource-Management-System

**Deployment Platform:** Render

> **Demo and Privacy Notice:** This application uses fictional employee records and sample payroll values for demonstration purposes. Do not enter real employee identity, contact, bank, leave, or payroll information.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React.js, TypeScript, Vite |
| Backend | Node.js, Express.js, TypeScript |
| Database | PostgreSQL |
| ORM | Prisma ORM |
| Authentication | JWT, HttpOnly Cookies, bcrypt |
| API Architecture | REST API |
| Reporting | Excel and PDF exports |
| Development Tools | VS Code, npm, Docker Desktop |
| Deployment | Render |

---

## Features

### 1. Employee Database Management

- Create, view, update, and manage employee profiles.
- Maintain employee ID, name, designation, department, joining date, and contact details.
- Categorize employees department-wise.
- Search and filter employee records.
- Track employee employment status.
- Maintain an audit history of changes.

### 2. Attendance Management

- Maintain monthly attendance registers.
- Mark employees as Present, Absent, Weekly Off, or Leave.
- Track late arrivals.
- View attendance summaries and percentages.
- Maintain a company-wide holiday calendar.
- Calculate attendance percentages while excluding weekends, holidays, and recorded leave.

### 3. Leave Management

- Manage Casual Leave (CL), Sick Leave (SL), and Earned Leave (EL).
- Allow employees to submit leave applications.
- Allow HR users to approve or reject leave requests.
- Track employee leave balances.
- Validate overlapping leave requests and available leave balances.
- Calculate leave days while considering holidays.
- Synchronize attendance records after leave approval.

### 4. Payroll Management

- Create and manage employee salary structures.
- Maintain basic salary, HRA, conveyance, and special allowances.
- Configure PF, ESI, and professional tax assumptions.
- Maintain employee-specific statutory eligibility.
- Calculate monthly earnings and deductions.
- Process payroll and maintain payroll history.
- Generate PDF payslips.
- Restrict employee payslip access to the respective employee.

### 5. Employee Onboarding

- Maintain onboarding document statuses.
- Track offer letters, appointment letters, identity proof, PAN verification, education certificates, and other joining requirements.
- Manage employee induction checklists.
- Monitor onboarding progress.

**Note:** The application tracks onboarding document statuses. It does not upload or store document images.

### 6. Reports and Exports

Generate and download reports for:

- Employee information.
- Attendance.
- Leave management.
- Payroll.
- Employee joiners and exits.

Reports can be exported in Excel and PDF formats.

### 7. Dashboard and Authentication

- Centralized HR dashboard.
- Role-based navigation and permissions.
- JWT-based authentication using HttpOnly, SameSite cookies.
- Password hashing using bcrypt.
- Server-side input validation.
- API-level authorization.
- Employee-specific data access.
- Audit history and application status feedback.

---

## User Roles and Permissions

| User Role | Responsibilities |
|---|---|
| HR Admin | Employee and user management, attendance, leave decisions, payroll configuration, payroll processing, and all reports. |
| HR Executive | Employee management, attendance, leave management, onboarding, and permitted non-payroll reports. |
| Employee | Personal dashboard, leave applications, leave balances, personal onboarding checklist, and own payslips. |

The application uses role-based authorization to restrict access to sensitive employee and payroll information.

---

## Demo Login Accounts

The application includes fictional demo accounts for testing.

| Role | Email |
|---|---|
| HR Admin | `admin@demo.hrms` |
| HR Executive | `hr.exec@demo.hrms` |
| Employee | `aarav.mehta@example.test` |

### Password Configuration

Passwords are configured through Render environment variables:

- `DEMO_ADMIN_PASSWORD`
- `DEMO_EXEC_PASSWORD`
- `DEMO_EMPLOYEE_PASSWORD`

The passwords are not published in this repository. Demo credentials should be shared separately with authorized evaluators.

Other seeded employees can log in using their respective `example.test` email addresses and the employee demo password.

---

## Project Setup – Local Development

### Requirements

- Node.js 20.19+ or 22.12+.
- npm.
- Docker Desktop with Docker Compose, or an authorized PostgreSQL 14+ database.
- Git.

### 1. Clone the Repository

Open PowerShell and execute:

```powershell
git clone https://github.com/PES2UG23CS451/Human-Resource-Management-System.git
```

Navigate to the project directory:

```powershell
cd Human-Resource-Management-System
```

### 2. Install Dependencies

```powershell
npm install
```

### 3. Configure Environment Variables

Copy the example environment file:

```powershell
Copy-Item .env.example .env
```

Edit the root `.env` file and configure:

- `POSTGRES_PASSWORD`: A new local development database password.
- `DATABASE_URL`: Your PostgreSQL connection URL.
- `JWT_SECRET`: A cryptographically random secret of at least 32 characters.

Make sure the password in `DATABASE_URL` matches `POSTGRES_PASSWORD`.

The backend and Prisma CLI also require the environment file. Copy it into the backend directory:

```powershell
Copy-Item .env backend\.env
```

Keep both `.env` files local. Never commit passwords or environment secrets to GitHub.

### 4. Start PostgreSQL

Make sure Docker Desktop is running.

```powershell
docker compose up -d postgres
```

The PostgreSQL container uses host port `55432` to avoid conflicts with an existing local PostgreSQL service.

### 5. Generate Prisma Client

```powershell
npm run db:generate
```

### 6. Apply Database Migrations

```powershell
npm run db:migrate
```

### 7. Insert Fictional Demo Data

```powershell
npm run db:seed
```

### 8. Start the Application

```powershell
npm run dev
```

Open the application in your browser:

**Frontend:** http://localhost:5173

**Backend API:** http://localhost:4000

The Vite development server proxies API requests to the Express backend.

---

## Deployment – Render

PeopleDesk is deployed on Render using a Blueprint configuration and a managed PostgreSQL database.

### Deployment Details

| Configuration | Value |
|---|---|
| Hosting Platform | Render |
| Web Service | Node.js |
| Database | PostgreSQL 16 |
| Region | Singapore |
| Frontend | React.js production build |
| Backend | Express.js REST API |
| Database Access | Prisma ORM |
| Deployment Type | Blueprint-managed |

### Deployment Process

1. Push the project source code to GitHub.
2. Connect the GitHub repository to Render.
3. Create a Blueprint using the root `render.yaml` configuration.
4. Configure the required environment variables.
5. Render installs dependencies and builds the frontend and backend.
6. Prisma applies pending database migrations.
7. The seed script initializes fictional departments, employees, users, attendance, leave balances, salary structures, and onboarding records.
8. The Express backend starts and serves the frontend and API.

### Environment Variables

The following environment variables are configured in Render:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL database connection |
| `JWT_SECRET` | JWT signing secret |
| `JWT_EXPIRES_IN` | Authentication token expiration |
| `NODE_ENV` | Application environment |
| `DEMO_ADMIN_PASSWORD` | HR Admin demo password |
| `DEMO_EXEC_PASSWORD` | HR Executive demo password |
| `DEMO_EMPLOYEE_PASSWORD` | Employee demo password |
| `NODE_VERSION` | Node.js version |

### Startup Command

The current Render startup command is:

```bash
npm run db:migrate && npm run db:seed && npm --workspace backend run start
```

This command:

1. Applies pending database migrations.
2. Runs the database seed script.
3. Starts the backend server.

The seed script uses upserts and duplicate checks for most sample records. It also synchronizes demo account password hashes with the configured environment variables whenever it runs.

### Free Hosting Limitations

The application currently uses Render's free plan.

- The web service may spin down after inactivity.
- The first request after inactivity can take approximately 50 seconds or more.
- The free PostgreSQL database expires after its specified free-plan period.
- Free database backups and long-term data retention are not guaranteed.

This deployment is intended for temporary demonstration and practical assessment purposes, not production HR operations.

---

## Project Structure

```text
Human-Resource-Management-System/
│
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/
│   │   └── seed.ts
│   │
│   ├── src/
│   │   ├── controllers/
│   │   ├── middleware/
│   │   ├── routes/
│   │   └── utils/
│   │
│   └── package.json
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── lib/
│   │   └── pages/
│   │
│   └── package.json
│
├── docker-compose.yml
├── render.yaml
├── package.json
├── .env.example
└── README.md
```

---

## Common Commands

| Command | Description |
|---|---|
| `npm install` | Install project dependencies |
| `npm run dev` | Start frontend and backend |
| `npm run build` | Build frontend and backend |
| `npm run db:generate` | Generate Prisma Client |
| `npm run db:migrate` | Apply database migrations |
| `npm run db:migrate:dev` | Create and apply development migrations |
| `npm run db:seed` | Insert fictional demo data |
| `npm --workspace backend test` | Run backend tests |
| `npm --workspace frontend run lint` | Run frontend lint checks |

---

## Security and Privacy

PeopleDesk is a practical sample application and is not a production security or statutory payroll compliance certification.

Security measures implemented include:

- Password hashing using bcrypt.
- JWT-based authentication.
- HttpOnly and SameSite cookies.
- Role-based API authorization.
- Server-side input validation.
- Employee-specific data access restrictions.
- Audit history for important changes.

Before using the application in a real organization:

- Replace all demo accounts and credentials.
- Use an approved managed PostgreSQL database.
- Store secrets in a secure secret-management system.
- Configure database backups and retention.
- Review access permissions and audit policies.
- Complete the organization's security and privacy review.
- Verify applicable payroll rules and statutory requirements.

PF, ESI, and professional tax calculations are disabled by default. The sample configuration does not determine legal eligibility or certify statutory compliance. Professional tax uses a configurable sample flat amount rather than jurisdiction-specific tax bands.

---

## Conclusion

PeopleDesk HRMS provides a centralized platform for managing employee information, attendance, leave applications, payroll inputs, employee onboarding, and HR reports.

The project demonstrates full-stack web development, REST API integration, relational database management, authentication, role-based authorization, and cloud deployment.

**Project:** PeopleDesk HRMS

**Live Application:** https://peopledesk-demo-1bac.onrender.com/login

**GitHub Repository:** https://github.com/PES2UG23CS451/Human-Resource-Management-System