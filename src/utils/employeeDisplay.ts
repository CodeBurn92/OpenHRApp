export function getDirectoryDesignation(designation: string | null | undefined): string {
  const value = designation?.trim();
  return !value || value.toLowerCase() === 'staff' ? 'Employee' : value;
}

export function getDirectoryDepartment(department: string | null | undefined): string {
  return department?.trim() || 'Unassigned';
}
