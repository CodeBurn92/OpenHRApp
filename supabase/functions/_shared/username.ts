export const normalizeUsername = (value: string): string => value.trim().toLowerCase();

export const usernamesMatch = (left: string, right: string): boolean =>
  normalizeUsername(left) === normalizeUsername(right);

export const isValidUsername = (value: string): boolean =>
  /^[a-z0-9](?:[a-z0-9._-]{1,28}[a-z0-9])$/.test(value);

export const usernameAuthEmail = async (username: string): Promise<string> => {
  const identity = normalizeUsername(username);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return `u${hash}@users.openhrapp.invalid`;
};
