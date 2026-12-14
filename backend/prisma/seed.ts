import 'dotenv/config';
import bcrypt from 'bcrypt';
import {
  AttendanceStatus,
  EmploymentStatus,
  InductionStatus,
  LeaveRequestStatus,
  OnboardingStatus,
  PrismaClient,
  UserRole,
} from '@prisma/client';

const prisma = new PrismaClient();
const departments = [
  'Human Resources', 'Finance', 'Technology', 'Sales', 'Operations',
  'Customer Support', 'Marketing',
];
const leaveTypeDefinitions = [
  { code: 'CL', name: 'Casual Leave', entitlement: 12 },
  { code: 'SL', name: 'Sick Leave', entitlement: 12 },
  { code: 'EL', name: 'Earned Leave', entitlement: 15 },
];
const people = [
  ['EMP001','Aarav','Mehta','HR Executive','Human Resources','2024-02-12','aarav.mehta@example.test'],
  ['EMP002','Diya','Nair','Accounts Executive','Finance','2023-07-03','diya.nair@example.test'],
  ['EMP003','Kabir','Shah','Software Engineer','Technology','2022-11-14','kabir.shah@example.test'],
  ['EMP004','Mira','Iyer','Recruiter','Human Resources','2025-01-06','mira.iyer@example.test'],
  ['EMP005','Rohan','Das','Sales Associate','Sales','2024-08-19','rohan.das@example.test'],
  ['EMP006','Anaya','Rao','Operations Associate','Operations','2023-04-10','anaya.rao@example.test'],
  ['EMP007','Ishaan','Kapoor','Finance Analyst','Finance','2025-05-05','ishaan.kapoor@example.test'],
  ['EMP008','Tara','Menon','Support Specialist','Customer Support','2026-12-01','tara.menon@example.test'],
  ['EMP009','Neel','Joshi','QA Analyst','Technology','2024-10-07','neel.joshi@example.test'],
  ['EMP010','Sana','Kulkarni','Marketing Associate','Marketing','2026-12-07','sana.kulkarni@example.test'],
] as const;
const onboardingDocs = [
  'Offer letter', 'Appointment letter', 'Identity proof', 'PAN verification',
  'Education certificates', 'Bank details status', 'Emergency contact',
];
const inductionTopics = [
  'Company overview', 'Policies and code of conduct', 'Attendance and leave workflow',
  'Payroll and payslip access', 'Safety and security briefing', 'Role and manager introduction',
];

const dateOnly = (value: string) => new Date(`${value}T00:00:00.000Z`);

function getDemoPassword(key: string, developmentFallback: string): string {
  const password = process.env[key] || (process.env.NODE_ENV === 'production' ? '' : developmentFallback);
  if (password.length < 12) {
    throw new Error(`${key} must be configured with at least 12 characters.`);
  }
  return password;
}

async function main(): Promise<void> {
  const departmentRows = new Map<string, { id: string }>();
  for (const name of departments) {
    const department = await prisma.department.upsert({ where: { name }, create: { name }, update: { active: true } });
    departmentRows.set(name, department);
  }
  const leaveTypes = [];
  for (const type of leaveTypeDefinitions) {
    leaveTypes.push(await prisma.leaveType.upsert({
      where: { code: type.code },
      create: { code: type.code, name: type.name, annualEntitlement: type.entitlement },
      update: { name: type.name, annualEntitlement: type.entitlement, active: true },
    }));
  }

  const employeeRows = [];
  for (const [index, person] of people.entries()) {
    const [employeeCode, firstName, lastName, title, departmentName, joinDate, email] = person;
    const department = departmentRows.get(departmentName)!;
    const designation = await prisma.designation.upsert({
      where: { name_departmentId: { name: title, departmentId: department.id } },
      create: { name: title, departmentId: department.id },
      update: {},
    });
    const employee = await prisma.employee.upsert({
      where: { employeeCode },
      create: {
        employeeCode, firstName, lastName, email, phone: `000000${String(index + 1).padStart(4, '0')}`,
        departmentId: department.id, designationId: designation.id, joiningDate: dateOnly(joinDate),
        status: EmploymentStatus.ACTIVE, emergencyContact: 'Dummy contact not provided',
      },
      update: { firstName, lastName, email, departmentId: department.id, designationId: designation.id },
    });
    employeeRows.push(employee);
  }

  const adminHash = await bcrypt.hash(getDemoPassword('DEMO_ADMIN_PASSWORD', 'ChangeMe#2026Admin!'), 12);
  const executiveHash = await bcrypt.hash(getDemoPassword('DEMO_EXEC_PASSWORD', 'ChangeMe#2026Exec!'), 12);
  const employeeHash = await bcrypt.hash(getDemoPassword('DEMO_EMPLOYEE_PASSWORD', 'ChangeMe#2026Employee!'), 12);
  const admin = await prisma.user.upsert({
    where: { email: 'admin@demo.hrms' },
    create: { email: 'admin@demo.hrms', passwordHash: adminHash, role: UserRole.HR_ADMIN },
    update: { passwordHash: adminHash, role: UserRole.HR_ADMIN },
  });
  await prisma.user.upsert({
    where: { email: 'hr.exec@demo.hrms' },
    create: { email: 'hr.exec@demo.hrms', passwordHash: executiveHash, role: UserRole.HR_EXECUTIVE },
    update: { passwordHash: executiveHash, role: UserRole.HR_EXECUTIVE },
  });

  const year = new Date().getUTCFullYear();
  for (const [index, employee] of employeeRows.entries()) {
    await prisma.user.upsert({
      where: { email: employee.email },
      create: { email: employee.email, passwordHash: employeeHash, role: UserRole.EMPLOYEE, employeeId: employee.id },
      update: { passwordHash: employeeHash, role: UserRole.EMPLOYEE, employeeId: employee.id },
    });
    await prisma.leaveBalance.createMany({
      data: leaveTypes.map((leaveType) => ({
        employeeId: employee.id,
        leaveTypeId: leaveType.id,
        year,
        accrued: leaveType.annualEntitlement,
      })),
      skipDuplicates: true,
    });
    for (const documentType of onboardingDocs) {
      await prisma.onboardingDocument.upsert({
        where: { employeeId_documentType: { employeeId: employee.id, documentType } },
        create: {
          employeeId: employee.id,
          documentType,
          status: index === 9 && ['Offer letter', 'Appointment letter'].includes(documentType) ? OnboardingStatus.RECEIVED : OnboardingStatus.PENDING,
        },
        update: {},
      });
    }
    for (const title of inductionTopics) {
      await prisma.inductionTask.upsert({
        where: { employeeId_title: { employeeId: employee.id, title } },
        create: { employeeId: employee.id, title, status: InductionStatus.PENDING },
        update: {},
      });
    }
    const basic = 28000 + index * 2500;
    const existingStructure = await prisma.salaryStructure.findFirst({
      where: { employeeId: employee.id, effectiveFrom: dateOnly('2026-01-01') },
    });
    const structureData = {
      employeeId: employee.id,
      effectiveFrom: dateOnly('2026-01-01'),
      basic,
      hra: Math.round(basic * 0.3),
      conveyance: 1800,
      specialAllowance: 1200,
      pfEligible: false,
      esiEligible: false,
    };
    if (existingStructure) await prisma.salaryStructure.update({ where: { id: existingStructure.id }, data: structureData });
    else await prisma.salaryStructure.create({ data: structureData });
  }

  await prisma.payrollRule.upsert({
    where: { id: 'default' },
    create: {
      id: 'default', currency: 'INR', pfEnabled: false, employeePfRate: 0, employerPfRate: 0,
      esiEnabled: false, employeeEsiRate: 0, employerEsiRate: 0,
      professionalTaxEnabled: false, professionalTaxFlat: 0,
    },
    update: {},
  });

  const today = new Date();
  const todayUtc = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const monthStart = new Date(Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), 1));
  const attendanceRows = [];
  for (const employee of employeeRows) {
    const person = people.find((item) => item[0] === employee.employeeCode)!;
    const start = dateOnly(person[5]) > monthStart ? dateOnly(person[5]) : monthStart;
    for (const date = new Date(start); date <= todayUtc; date.setUTCDate(date.getUTCDate() + 1)) {
      const weekday = date.getUTCDay();
      const iso = date.toISOString().slice(0, 10);
      const status = weekday === 0 || weekday === 6
        ? AttendanceStatus.WEEKLY_OFF
        : employee.employeeCode === 'EMP006' && iso.endsWith('-04')
          ? AttendanceStatus.ABSENT
          : AttendanceStatus.PRESENT;
      const shiftStart = new Date('1970-01-01T09:00:00.000Z');
      attendanceRows.push({
        employeeId: employee.id,
        date: new Date(date),
        status,
        shiftStart,
        checkIn: status === AttendanceStatus.PRESENT ? new Date('1970-01-01T09:00:00.000Z') : null,
        checkOut: status === AttendanceStatus.PRESENT ? new Date('1970-01-01T17:30:00.000Z') : null,
        lateMinutes: 0,
      });
    }
  }
  await prisma.attendance.createMany({ data: attendanceRows, skipDuplicates: true });

  const pendingDate = new Date(Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), todayUtc.getUTCDate() + 2));
  const pendingEnd = new Date(pendingDate);
  for (const employeeCode of ['EMP002', 'EMP004']) {
    const employee = employeeRows.find((item) => item.employeeCode === employeeCode)!;
    const type = leaveTypes.find((item) => item.code === 'CL')!;
    const existing = await prisma.leaveRequest.findFirst({ where: { employeeId: employee.id, startDate: pendingDate, status: LeaveRequestStatus.PENDING } });
    if (!existing) {
      await prisma.leaveRequest.create({
        data: {
          employeeId: employee.id,
          leaveTypeId: type.id,
          startDate: pendingDate,
          endDate: pendingEnd,
          days: 1,
          reason: 'Sample personal leave request',
        },
      });
    }
  }
  await prisma.payrollPeriod.upsert({
    where: { year_month: { year: todayUtc.getUTCFullYear(), month: todayUtc.getUTCMonth() + 1 } },
    create: { year: todayUtc.getUTCFullYear(), month: todayUtc.getUTCMonth() + 1 },
    update: {},
  });

  console.info('Seeded fictional departments, employees, users, attendance, leave balances, salary structures, and onboarding.');
  if (process.env.NODE_ENV === 'production') {
    console.info('Production demo accounts seeded; retrieve their passwords from the deployment secret settings.');
  } else {
    console.info('Demo users: admin@demo.hrms / ChangeMe#2026Admin!; hr.exec@demo.hrms / ChangeMe#2026Exec!; any employee email / ChangeMe#2026Employee!');
  }
  console.info('Payroll statutory rules remain disabled until an authorized administrator configures and verifies them.');
  void admin;
}

main()
  .catch((error: unknown) => {
    console.error('Database seed failed.', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
