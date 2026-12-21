import { describe, expect, it } from 'vitest';
import { generateOfficialEmployeeId } from '../../supabase/functions/_shared/officialEmployeeId';
import { usernamesMatch } from '../../supabase/functions/_shared/username';
import { getDirectoryDepartment, getDirectoryDesignation } from '../utils/employeeDisplay';

describe('official employee IDs', () => {
  it('uses the normalized username and current UTC year', () => {
    expect(generateOfficialEmployeeId('Diptesh', new Date('2026-12-21T18:32:29.509Z')))
      .toBe('Diptesh-2026');
  });

  it('rejects invalid usernames instead of creating malformed IDs', () => {
    expect(() => generateOfficialEmployeeId('bad username', new Date('2026-01-01T00:00:00.000Z')))
      .toThrow('A valid username is required to generate an employee ID');
  });

  it('compares usernames case-insensitively for idempotent edits', () => {
    expect(usernamesMatch('Diptesh', 'diptesh')).toBe(true);
    expect(usernamesMatch('diptesh', 'diptesh2')).toBe(false);
  });

  it('displays the default designation as Employee, including legacy Staff values', () => {
    expect(getDirectoryDesignation(null)).toBe('Employee');
    expect(getDirectoryDesignation(' Staff ')).toBe('Employee');
    expect(getDirectoryDesignation('Software Developer')).toBe('Software Developer');
  });

  it('preserves selected department names and only defaults missing values', () => {
    expect(getDirectoryDepartment('  LOGWINTECH  ')).toBe('LOGWINTECH');
    expect(getDirectoryDepartment('')).toBe('Unassigned');
    expect(getDirectoryDepartment(null)).toBe('Unassigned');
  });
});
