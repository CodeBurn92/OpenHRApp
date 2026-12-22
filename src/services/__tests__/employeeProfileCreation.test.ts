import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  notify: vi.fn(),
}));

vi.mock('../supabase', () => ({
  supabase: { auth: { getSession: mocks.getSession } },
  isSupabaseConfigured: () => true,
  getSupabaseStorageUrl: vi.fn(),
}));

vi.mock('../api.client', () => ({
  apiClient: { notify: mocks.notify },
  dedupe: (_key: string, operation: () => unknown) => operation(),
  resolveOrgId: vi.fn(),
}));

vi.mock('../../utils/employeeDisplay', () => ({
  getDirectoryDepartment: (value: string) => value,
  getDirectoryDesignation: (value: string) => value,
}));

vi.mock('../../utils/avatarUpload', () => ({
  createAvatarFile: vi.fn(),
}));

describe('employeeService.createEmployeeProfile', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://supabase.example');
    mocks.getSession.mockReset().mockResolvedValue({
      data: { session: { access_token: 'admin-session-token' } },
    });
    mocks.notify.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('creates a directory profile without sending login credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ success: true, profileId: 'profile-id', employeeId: 'EMP-2026-ABC123' }),
      { status: 201, headers: { 'Content-Type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    const { employeeService } = await import('../employee.service');

    await employeeService.createEmployeeProfile({
      name: 'Taylor Reed',
      email: 'taylor@example.com',
      employeeId: '',
      department: 'Operations',
      designation: 'Coordinator',
      role: 'EMPLOYEE',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://supabase.example/functions/v1/create-employee',
      expect.objectContaining({
        method: 'POST',
        headers: { Authorization: 'Bearer admin-session-token' },
      }),
    );
    const requestBody = fetchMock.mock.calls[0][1].body as FormData;
    const employeeData = JSON.parse(requestBody.get('employeeData') as string);
    expect(employeeData).toMatchObject({
      name: 'Taylor Reed',
      email: 'taylor@example.com',
      role: 'EMPLOYEE',
    });
    expect(employeeData).not.toHaveProperty('username');
    expect(employeeData).not.toHaveProperty('password');
    expect(mocks.notify).toHaveBeenCalledOnce();
  });
});
