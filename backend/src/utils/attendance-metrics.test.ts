import assert from 'node:assert/strict';
import { AttendanceStatus } from '@prisma/client';
import { describe, it } from 'node:test';
import { calculateAttendanceMetrics } from './attendance-metrics';
import { parseDate } from './dates';

describe('calculateAttendanceMetrics', () => {
  it('excludes holidays, weekends, and leave while counting late scheduled arrivals', () => {
    const summary = calculateAttendanceMetrics({
      start: parseDate('2026-12-01'),
      end: parseDate('2026-12-08'),
      employmentStart: parseDate('2026-12-01'),
      employmentEnd: parseDate('2026-12-08'),
      holidayDates: new Set(['2026-12-03']),
      records: [
        { date: parseDate('2026-12-01'), status: AttendanceStatus.PRESENT, lateMinutes: 12 },
        { date: parseDate('2026-12-02'), status: AttendanceStatus.LEAVE, lateMinutes: 0 },
        { date: parseDate('2026-12-03'), status: AttendanceStatus.PRESENT, lateMinutes: 5 },
        { date: parseDate('2026-12-04'), status: AttendanceStatus.WEEKLY_OFF, lateMinutes: 0 },
        { date: parseDate('2026-12-05'), status: AttendanceStatus.PRESENT, lateMinutes: 0 },
        { date: parseDate('2026-12-07'), status: AttendanceStatus.PRESENT, lateMinutes: 0 },
        { date: parseDate('2026-12-08'), status: AttendanceStatus.ABSENT, lateMinutes: 0 },
      ],
    });

    assert.deepEqual(summary, {
      scheduled: 4,
      present: 2,
      absent: 1,
      leave: 1,
      weeklyOff: 1,
      holidays: 1,
      lateArrivals: 1,
      attendancePercentage: 66.67,
      unmarked: 0,
    });
  });
});
