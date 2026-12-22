import { describe, expect, it } from 'vitest';
import { filterAuditAttendance, getDateRangeFromPreset, formatWorkingDuration } from '../attendanceUtils';
import { Attendance, Employee } from '../../types';

describe('filterAuditAttendance', () => {
  it('excludes Admin and HR attendance from organization audit records', () => {
    const employees = [
      { id: 'admin-1', role: 'ADMIN' },
      { id: 'hr-1', role: 'HR' },
      { id: 'employee-1', role: 'EMPLOYEE' },
    ] as Employee[];
    const logs = [
      { id: '1', employeeId: 'admin-1', date: '2026-12-22' },
      { id: '2', employeeId: 'hr-1', date: '2026-12-22' },
      { id: '3', employeeId: 'employee-1', date: '2026-12-22' },
    ] as Attendance[];

    expect(filterAuditAttendance(logs, employees).map(log => log.id)).toEqual(['3']);
  });

  it('excludes attendance from deleted or stale employee IDs', () => {
    const employees = [
      { id: 'employee-1', role: 'EMPLOYEE' },
      { id: 'employee-2', role: 'EMPLOYEE' },
    ] as Employee[];
    const logs = [
      { id: '1', employeeId: 'employee-1', date: '2026-12-22' },
      { id: '2', employeeId: 'deleted-employee', date: '2026-12-22' },
    ] as Attendance[];

    expect(filterAuditAttendance(logs, employees).map(log => log.id)).toEqual(['1']);
  });
});

describe('getDateRangeFromPreset', () => {
  it('clamps current period presets to the current date', () => {
    const today = new Date(2026, 11, 22, 12, 0, 0);

    expect(getDateRangeFromPreset('THIS_MONTH', today)).toEqual({
      startDate: '2026-12-01',
      endDate: '2026-12-22',
    });
    expect(getDateRangeFromPreset('THIS_YEAR', today)).toEqual({
      startDate: '2026-01-01',
      endDate: '2026-12-22',
    });
  });
});

describe('formatWorkingDuration', () => {
  it('formats a completed employee workday', () => {
    expect(formatWorkingDuration('09:15', '18:45', '2026-12-22')).toBe('9h 30m');
  });

  it('uses live elapsed time for an active today session', () => {
    const now = new Date(2026, 11, 22, 15, 30, 0);
    expect(formatWorkingDuration('09:15', undefined, '2026-12-22', now)).toBe('6h 15m');
  });
});
