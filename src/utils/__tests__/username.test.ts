import { describe, expect, it } from 'vitest';
import { isValidUsername, normalizeUsername, usernameAuthEmail } from '../username';

describe('username normalization and validation', () => {
  it('normalizes usernames for consistent sign-in', () => {
    expect(normalizeUsername('  Alice.Smith  ')).toBe('alice.smith');
  });

  it('accepts usernames within the supported format and rejects invalid boundaries', () => {
    expect(isValidUsername('abc')).toBe(true);
    expect(isValidUsername('a'.repeat(30))).toBe(true);
    expect(isValidUsername('ab')).toBe(false);
    expect(isValidUsername('.alice')).toBe(false);
    expect(isValidUsername('alice_')).toBe(false);
    expect(isValidUsername('alice smith')).toBe(false);
    expect(isValidUsername('a'.repeat(31))).toBe(false);
  });
});

describe('usernameAuthEmail', () => {
  it('creates a stable internal identity from a globally unique username', async () => {
    const first = await usernameAuthEmail('Alice');
    expect(first).toBe(await usernameAuthEmail(' alice '));
    expect(first).toMatch(/^u[0-9a-f]{64}@users\.openhrapp\.invalid$/);
  });
});
