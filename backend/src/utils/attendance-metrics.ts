import { AttendanceStatus } from '@prisma/client';
import { workingDays } from './dates';

export interface AttendanceMetricRecord {
  date: Date;
  status: AttendanceStatus;
  lateMinutes: number;
}

export function calculateAttendanceMetrics(input: {
  start: Date;
  end: Date;
  employmentStart: Date;
  employmentEnd: Date;
  records: AttendanceMetricRecord[];
  holidayDates: ReadonlySet<string>;
}) {
  const employedStart = input.employmentStart > input.start ? input.employmentStart : input.start;
  const employedEnd = input.employmentEnd < input.end ? input.employmentEnd : input.end;
  if (employedEnd < employedStart) {
    return { scheduled: 0, present: 0, absent: 0, leave: 0, weeklyOff: 0, holidays: 0, lateArrivals: 0, attendancePercentage: 0, unmarked: 0 };
  }

  const scheduledDays = workingDays(employedStart, employedEnd, input.holidayDates);
  const weeklyOffDates = new Set(input.records
    .filter((record) => record.status === AttendanceStatus.WEEKLY_OFF)
    .map((record) => record.date.toISOString().slice(0, 10)));
  const scheduledDates = new Set(scheduledDays
    .map((date) => date.toISOString().slice(0, 10))
    .filter((date) => !weeklyOffDates.has(date)));
  const holidayCount = [...input.holidayDates].filter((date) => {
    const parsed = new Date(`${date}T00:00:00.000Z`);
    const weekday = parsed.getUTCDay();
    return parsed >= employedStart && parsed <= employedEnd && weekday !== 0 && weekday !== 6;
  }).length;
  const records = input.records.filter((record) => {
    const date = record.date.toISOString().slice(0, 10);
    return date >= employedStart.toISOString().slice(0, 10)
      && date <= employedEnd.toISOString().slice(0, 10)
      && (record.status === AttendanceStatus.WEEKLY_OFF || scheduledDates.has(date));
  });
  const count = (status: AttendanceStatus) => records.filter((record) => record.status === status).length;
  const present = count(AttendanceStatus.PRESENT);
  const absent = count(AttendanceStatus.ABSENT);
  const leave = count(AttendanceStatus.LEAVE);
  const eligible = Math.max(0, scheduledDates.size - leave);

  return {
    scheduled: scheduledDates.size,
    present,
    absent,
    leave,
    weeklyOff: count(AttendanceStatus.WEEKLY_OFF),
    holidays: holidayCount,
    lateArrivals: records.filter((record) => record.status === AttendanceStatus.PRESENT && record.lateMinutes > 0).length,
    attendancePercentage: eligible > 0 ? Math.round((present / eligible) * 10000) / 100 : 0,
    unmarked: Math.max(0, eligible - present - absent),
  };
}
