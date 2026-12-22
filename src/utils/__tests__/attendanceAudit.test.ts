import { describe, expect, it } from 'vitest';
import { filterAuditAttendance, getDateRangeFromPreset, calculateWorkingHours, formatWorkingHours } from '../attendanceUtils';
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

describe('working hours', () => {
  it('sums completed workdays and ignores active or invalid records', () => {
    const logs = [
      { id: '1', employeeId: 'employee-1', date: '2026-12-22', checkIn: '09:00', checkOut: '18:30' },
      { id: '2', employeeId: 'employee-1', date: '2026-12-21', checkIn: '10:15', checkOut: '17:45' },
      { id: '3', employeeId: 'employee-2', date: '2026-12-22', checkIn: '12:00', checkOut: '-' },
    ] as Attendance[];

    const minutes = calculateWorkingHours(
      logs,
      new Date(2026, 11, 21, 18, 0, 0),
    );
    expect(minutes).toBe(1020);
    expect(formatWorkingHours(minutes)).toBe('17h');
  });

  it('includes elapsed time for an active session on today', () => {
    const now = new Date(2026, 11, 22, 15, 30, 0);
    const logs = [
      { id: '1', employeeId: 'employee-1', date: '2026-12-22', checkIn: '09:15', checkOut: '-' },
    ] as Attendance[];

    expect(formatWorkingHours(calculateWorkingHours(logs, now))).toBe('6h 15m');
  });
});
