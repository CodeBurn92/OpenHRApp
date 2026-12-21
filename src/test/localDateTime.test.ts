import { describe, expect, it } from 'vitest';
import {
  addCalendarDays,
  getLocalDateYmd,
  getPastSessionCheckoutAtMidnight,
  localDateTimeToUtcIso,
} from '../../supabase/functions/_shared/localDateTime';

describe('attendance local date-time helpers', () => {
  it('uses the organization timezone to detect the date boundary', () => {
    expect(getLocalDateYmd(new Date('2026-12-20T18:00:00.000Z'), 'Asia/Dhaka')).toBe('2026-12-21');
  });

  it('closes past sessions at midnight on the next local date', () => {
    expect(getPastSessionCheckoutAtMidnight('2026-12-20', '2026-12-21', 'Asia/Dhaka'))
      .toBe('2026-12-20T18:00:00.000Z');
  });

  it('leaves same-day and future sessions open', () => {
    expect(getPastSessionCheckoutAtMidnight('2026-12-21', '2026-12-21', 'Asia/Dhaka')).toBeNull();
    expect(getPastSessionCheckoutAtMidnight('2026-12-22', '2026-12-21', 'Asia/Dhaka')).toBeNull();
  });

  it('handles calendar-year, leap-day, and daylight-saving midnight boundaries', () => {
    expect(addCalendarDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addCalendarDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(localDateTimeToUtcIso('2026-03-08', '00:00:00', 'America/New_York'))
      .toBe('2026-03-08T05:00:00.000Z');
    expect(localDateTimeToUtcIso('2018-11-04', '00:00:00', 'America/Sao_Paulo'))
      .toBe('2018-11-04T03:00:00.000Z');
  });
});
