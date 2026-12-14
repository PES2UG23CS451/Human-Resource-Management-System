export type UserRole = 'HR_ADMIN' | 'HR_EXECUTIVE' | 'EMPLOYEE';
export type EmployeeStatus = 'ACTIVE' | 'ON_LEAVE' | 'EXITED';
export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LEAVE' | 'WEEKLY_OFF';
export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  employee: { id: string; employeeCode: string; name: string } | null;
}

export interface Department {
  id: string;
  name: string;
  activeEmployeeCount: number;
  designations: { id: string; name: string }[];
}

export interface Employee {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  departmentId: string;
  designationId: string;
  joiningDate: string;
  status: EmployeeStatus;
  exitDate: string | null;
  address?: string | null;
  emergencyContact?: string | null;
  department: { id: string; name: string };
  designation: { id: string; name: string };
}

export interface Attendance {
  id: string;
  date: string;
  status: AttendanceStatus;
  shiftStart: string;
  checkIn: string | null;
  checkOut: string | null;
  lateMinutes: number;
  notes?: string | null;
  employee: { id: string; employeeCode: string; firstName: string; lastName: string; department: { name: string } };
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  startDate: string;
  endDate: string;
  days: string;
  reason: string;
  status: LeaveStatus;
  reviewNote?: string | null;
  employee: { employeeCode: string; firstName: string; lastName: string; department: { name: string } };
  leaveType: { id: string; code: string; name: string };
}

export interface LeaveBalance {
  id: string;
  year: number;
  opening: string;
  accrued: string;
  used: string;
  available: number;
  leaveType: { id: string; code: string; name: string };
  employee: { id: string; employeeCode: string; firstName: string; lastName: string };
}

export interface PayrollRecord {
  id: string;
  basic: string;
  hra: string;
  conveyance: string;
  specialAllowance: string;
  gross: string;
  employeePf: string;
  employerPf: string;
  employeeEsi: string;
  employerEsi: string;
  professionalTax: string;
  otherEarnings: string;
  otherDeductions: string;
  net: string;
  currency: string;
  employee?: { employeeCode: string; firstName: string; lastName: string; department: { name: string } };
  period: { year: number; month: number; status: string };
}

export interface ApiErrorShape {
  message: string;
  code?: string;
  details?: { path: string; message: string }[];
}

export const fullName = (employee: Pick<Employee, 'firstName' | 'lastName'>) =>
  `${employee.firstName} ${employee.lastName}`;

export const formatMoney = (value: string | number, currency = 'INR') =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(value || 0));

export const formatDate = (value: string) =>
  new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value));
