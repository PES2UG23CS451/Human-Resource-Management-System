import { AppError } from './http';

export function parseDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new AppError(400, 'Date must use YYYY-MM-DD format.');
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new AppError(400, 'Date is invalid.');
  }
  return parsed;
}

export function parseTime(value: string | undefined): Date | null {
  if (!value) return null;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new AppError(400, 'Time must use HH:mm format.');
  return new Date(`1970-01-01T${value}:00.000Z`);
}

export function timeToMinutes(value: Date | null | undefined): number | null {
  if (!value) return null;
  return value.getUTCHours() * 60 + value.getUTCMinutes();
}

export function workingDays(start: Date, end: Date, holidays: ReadonlySet<string> = new Set()): Date[] {
  const result: Date[] = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    const weekday = cursor.getUTCDay();
    if (weekday !== 0 && weekday !== 6 && !holidays.has(cursor.toISOString().slice(0, 10))) result.push(new Date(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}

export function dateRangeForMonth(year: number, month: number): { start: Date; end: Date } {
  if (!Number.isInteger(year) || month < 1 || month > 12) throw new AppError(400, 'Invalid year or month.');
  return {
    start: new Date(Date.UTC(year, month - 1, 1)),
    end: new Date(Date.UTC(year, month, 0)),
  };
}

export function toNumber(value: { toString(): string } | number | null | undefined): number {
  return Number(value ?? 0);
}
