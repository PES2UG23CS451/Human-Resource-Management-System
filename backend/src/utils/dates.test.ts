import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseDate, workingDays } from './dates';

describe('workingDays', () => {
  it('excludes weekends and company holidays from leave days', () => {
    const days = workingDays(
      parseDate('2026-12-24'),
      parseDate('2026-12-28'),
      new Set(['2026-12-25']),
    );

    assert.deepEqual(days.map((date) => date.toISOString().slice(0, 10)), ['2026-12-24', '2026-12-28']);
  });
});
