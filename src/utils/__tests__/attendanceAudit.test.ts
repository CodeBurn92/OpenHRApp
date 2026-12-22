import { describe, expect, it } from 'vitest';
import { filterAuditAttendance } from '../attendanceUtils';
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
});
