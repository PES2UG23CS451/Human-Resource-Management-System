# PeopleDesk HRMS

PeopleDesk is a full-stack HRMS sample application with a React/TypeScript frontend, an Express/TypeScript REST API, and PostgreSQL persistence through Prisma. It preserves the original browser-only prototype in `index.html`; the full-stack application is started from the project root using the steps below.

> **Demo and privacy notice:** the included records and payroll values are fictional. Do not enter real employee identity, contact, bank, leave, or payroll information into this demo or any environment that has not been approved by your organization.

## Features

- JWT sign-in via an HttpOnly, SameSite cookie; bcrypt password hashes; API role checks for HR Admin, HR Executive, and Employee. HR Admins can update authorized accounts and reset passwords without retrieving existing passwords.
- Employee CRUD, profile view, status filters, search, department categorization, and audited changes.
- Monthly attendance entry and correction, late-arrival tracking, a company-wide holiday calendar, register and summary, and attendance percentages that exclude weekends, holidays, and recorded leave.
- Leave applications, HR approval/rejection, transactional overlap and balance checks, holiday-aware leave-day calculations, employee-selected leave balance summaries, and attendance synchronization after approval.
- HR Admin salary structures with audited editing for unprocessed periods, configurable PF/ESI/professional-tax assumptions with per-employee eligibility, monthly earnings/deductions, payroll processing limited to employees employed during the selected period, payroll history, and PDF payslips. Employees can only retrieve their own payslips.
- Onboarding document-status tracking and induction checklists. Documents are not uploaded or stored by the sample app.
- Employee, attendance, leave, payroll, and joiner/exit reports with Excel and PDF downloads.
- Dashboard, audit history, loading/error/empty states, responsive navigation, and server-side validation.

All operational application records are stored in PostgreSQL. The frontend does not use browser storage as its primary database.

## Requirements

- Node.js 20.19+ or 22.12+ (an active Node.js LTS release is recommended).
- npm.
- Docker Desktop with Docker Compose, or a PostgreSQL 14+ database you are authorized to use.

## Local setup (Windows PowerShell)

From the project root:

```powershell
npm install
Copy-Item .env.example .env
```

Edit `.env` before starting the application:

1. Set `POSTGRES_PASSWORD` to a new local development password.
2. Set the password portion of `DATABASE_URL` to the same value.
3. Replace `JWT_SECRET` with a cryptographically random secret of at least 32 characters. Do not reuse the example value.

The container publishes PostgreSQL on host port `55432` to avoid colliding with an existing local PostgreSQL service. The backend and Prisma CLI run from the `backend` workspace directory, so copy the configured environment file there as well:

```powershell
Copy-Item .env backend\.env
```

Keep both `.env` files local; they are ignored by Git. If you change database or JWT settings, update both copies.

Start the local PostgreSQL container (Docker Desktop must be running):

```powershell
docker compose up -d postgres
```

Generate the Prisma client, apply the checked-in migration, and load fictional demo data:

```powershell
npm run db:generate
npm run db:migrate
npm run db:seed
```

Run the API and frontend in development mode:

```powershell
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The Vite development server proxies `/api` requests to the Express API at `http://localhost:4000`.

If you use an approved external PostgreSQL instance instead of Docker, place its connection URL in `DATABASE_URL` and run the same Prisma commands. Do not commit `.env` or use a personal/production HR database for this sample without organizational approval.

## Deploy a public demo to Render

The root `render.yaml` Blueprint creates a single-origin web app and PostgreSQL database in Render's Singapore region. The API serves the built frontend, and the database URL stays on Render's private network.

1. Create a **private** GitHub repository and push this project to it. Do not commit `.env`, passwords, or real employee data.
2. In Render, choose **New → Blueprint**, connect the repository, and review the resources and plan before deploying.
3. The Blueprint generates a JWT secret and separate demo passwords. The first successful deploy applies database migrations and seeds fictional sample records. Find the initial passwords in the web service's environment settings under `DEMO_ADMIN_PASSWORD`, `DEMO_EXEC_PASSWORD`, and `DEMO_EMPLOYEE_PASSWORD`. Never paste secrets into source control or public messages.
4. Open the service's `onrender.com` URL and sign in with `hr.exec@demo.hrms` for a lower-privilege demo, or `admin@demo.hrms` to demonstrate Admin workflows. Employee accounts use the seeded `example.test` email addresses and the employee demo password.
5. Test sign-in/sign-out, employee data, attendance, leave, reports, and payroll only with the fictional sample records. Do not enter real personal, bank, or payroll information.

**Free preview limitations:** Render's free web service sleeps after 15 minutes without traffic, so the first visit may take about a minute to wake. Free PostgreSQL expires 30 days after creation; it has no backups and data can be deleted after the expiration grace period. This is for a temporary assessment demo, not production. Upgrade the database before expiry if you need to retain the demo data. For a persistent deployment, choose paid service and database plans in the Blueprint before creating the resources.

## Seed accounts

These are development-only credentials created by the seed script:

| Role | Email | Password |
|---|---|---|
| HR Admin | `admin@demo.hrms` | `ChangeMe#2026Admin!` |
| HR Executive | `hr.exec@demo.hrms` | `ChangeMe#2026Exec!` |
| Employee | `aarav.mehta@example.test` | `ChangeMe#2026Employee!` |

Other fictional employees can sign in using their `example.test` address from the employee directory and the same employee demo password. Change/remove every seeded account and password before exposing any deployment to another user. Seed data is repeatable and uses upserts.

## Common commands

```powershell
npm run build                    # Build API and frontend
npm --workspace frontend run lint
npm --workspace backend run build
npm --workspace backend test
npm run db:generate
npm run db:migrate               # Apply checked-in Prisma migrations
npm run db:migrate:dev           # Create a migration during local schema development
npm run db:seed
```

## Roles and workflow

- **HR Admin:** employee and user access, attendance, leave decisions, payroll structures/rules/processing, and all reports.
- **HR Executive:** employee, attendance, leave, onboarding, and non-payroll reports. Payroll records and payroll reports are restricted.
- **Employee:** dashboard, own leave requests/balances, own onboarding checklist, and own payslips. Employee API reads are scoped to the signed-in employee.

Payroll PF, ESI, and professional tax calculations are disabled by default. PF, ESI, and professional-tax eligibility must also be set on each salary structure; professional tax uses the configured sample flat amount and does not model jurisdiction-specific tax bands. Configure rules only with verified, company-approved assumptions; this software does not determine legal eligibility or certify statutory compliance. Monthly earning/deduction adjustments are employee- and period-specific. Payroll processing closes the sample period and there is no UI to reopen a processed period.

## Project layout

```text
backend/
  prisma/       schema, migrations, and fictional seed data
  src/
    controllers/ REST request handlers
    middleware/ authentication, role checks, and error handling
    routes/      API route definitions
    utils/       validation helpers, auditing, and date utilities
frontend/
  src/
    components/  shared application and UI components
    lib/         API and authentication clients
    pages/       dashboard and HRMS modules
```

## Security and production notes

The project is a practical sample, not a production security or compliance certification. Before a company deployment, provision managed PostgreSQL, replace all demo accounts, store secrets in a managed secret store, require HTTPS, configure backups and retention, review authorization and audit policies, and complete an organizational security/privacy review. Do not expose the development server or seeded credentials to the public internet.

The app stores onboarding document **statuses**, not document images. Seeded salaries are fictional and do not represent payroll advice or statutory rates.
