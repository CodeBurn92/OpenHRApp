export const normalizeOrgCode = (value: string): string => value.trim().toUpperCase();
export const normalizeUsername = (value: string): string => value.trim().toLowerCase();

export const isValidUsername = (value: string): boolean =>
  /^[a-z0-9](?:[a-z0-9._-]{1,28}[a-z0-9])$/.test(value);

export const usernameAuthEmail = async (orgCode: string, username: string): Promise<string> => {
  const identity = `${normalizeOrgCode(orgCode)}\u0000${normalizeUsername(username)}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return `u${hash}@users.openhrapp.invalid`;
};
