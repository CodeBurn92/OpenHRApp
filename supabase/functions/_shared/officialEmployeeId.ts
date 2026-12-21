import { isValidUsername, normalizeUsername } from './username.ts';

export function generateOfficialEmployeeId(username: string, date = new Date()): string {
  const normalizedUsername = normalizeUsername(username);
  if (!isValidUsername(normalizedUsername)) {
    throw new Error('A valid username is required to generate an employee ID');
  }

  const displayUsername = normalizedUsername.charAt(0).toUpperCase() + normalizedUsername.slice(1);
  return `${displayUsername}-${date.getUTCFullYear()}`;
}
