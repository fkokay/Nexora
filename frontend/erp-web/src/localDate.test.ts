import { describe, expect, it } from 'vitest';
import { localToday } from './localDate';

describe('localToday', () => {
  it('uses the local calendar just after midnight', () => {
    expect(localToday(new Date(2026, 11, 5, 0, 40))).toBe('2026-12-05');
  });

  it('adds days across a year end', () => {
    expect(localToday(new Date(2026, 11, 5, 0, 40), 30)).toBe('2027-01-04');
  });
});
