import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  notify: vi.fn(),
  createAvatarFile: vi.fn(),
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
  createAvatarFile: mocks.createAvatarFile,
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

  it('includes login credentials when create-login is requested', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ success: true, profileId: 'auth-user-id', employeeId: 'EMP-2026-ABC123' }),
      { status: 201, headers: { 'Content-Type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    const { employeeService } = await import('../employee.service');

    await employeeService.createEmployeeProfile({
      name: 'Akhilesh',
      createLogin: true,
      username: 'akhilesh',
      password: 'initial-pass',
    });

    const requestBody = fetchMock.mock.calls[0][1].body as FormData;
    const employeeData = JSON.parse(requestBody.get('employeeData') as string);
    expect(employeeData).toMatchObject({
      createLogin: true,
      username: 'akhilesh',
      password: 'initial-pass',
    });
  });

  it('sends an HR role when an Admin creates an HR login profile', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ success: true, profileId: 'hr-user-id', employeeId: 'EMP-2026-HR' }),
      { status: 201, headers: { 'Content-Type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    const { employeeService } = await import('../employee.service');

    await employeeService.createEmployeeProfile({
      name: 'HRName1',
      role: 'HR',
      createLogin: true,
      username: 'HRName1',
      password: 'HR@2002',
    });

    const requestBody = fetchMock.mock.calls[0][1].body as FormData;
    const employeeData = JSON.parse(requestBody.get('employeeData') as string);
    expect(employeeData).toMatchObject({
      role: 'HR',
      createLogin: true,
      username: 'HRName1',
      password: 'HR@2002',
    });
  });
});

describe('employeeService.enableEmployeeLogin', () => {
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

  it('creates login access using the employee profile and Admin/HR credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ success: true, profileId: 'auth-user-id', username: 'akhilesh' }),
      { status: 201, headers: { 'Content-Type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);
    const { employeeService } = await import('../employee.service');

    await employeeService.enableEmployeeLogin('profile-id', 'akhilesh', 'initial-pass');

    expect(fetchMock).toHaveBeenCalledWith(
      'https://supabase.example/functions/v1/enable-employee-login',
      expect.objectContaining({
        method: 'POST',
        headers: {
          Authorization: 'Bearer admin-session-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          profileId: 'profile-id',
          username: 'akhilesh',
          password: 'initial-pass',
        }),
      }),
    );
    expect(mocks.notify).toHaveBeenCalledOnce();
  });

  it('surfaces server errors and does not notify on failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ message: 'That username is already used' }),
      { status: 409, headers: { 'Content-Type': 'application/json' } },
    )));
    const { employeeService } = await import('../employee.service');

    await expect(employeeService.enableEmployeeLogin('profile-id', 'akhilesh', 'initial-pass'))
      .rejects.toThrow('That username is already used');
    expect(mocks.notify).not.toHaveBeenCalled();
  });
});

describe('employeeService.updateProfile', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://supabase.example');
    mocks.getSession.mockReset().mockResolvedValue({
      data: { session: { access_token: 'employee-session-token' } },
    });
    mocks.createAvatarFile.mockReset().mockResolvedValue(
      new File(['avatar'], 'profile.webp', { type: 'image/webp' }),
    );
    mocks.notify.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('allows an employee to upload a personal profile avatar', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(
      JSON.stringify({ success: true, userId: 'employee-id', avatar: 'employee-id/avatar.webp' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )));
    const { employeeService } = await import('../employee.service');

    await employeeService.updateProfile('employee-id', {
      name: 'Diptesh Pawar',
      email: 'diptesh@example.com',
      avatar: 'data:image/webp;base64,UklGRg==',
    });

    const fetchMock = vi.mocked(fetch);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://supabase.example/functions/v1/update-employee-profile',
      expect.objectContaining({
        method: 'POST',
        headers: { Authorization: 'Bearer employee-session-token' },
      }),
    );
    const requestBody = fetchMock.mock.calls[0][1]?.body as FormData;
    expect(JSON.parse(requestBody.get('updates') as string)).toEqual({
      name: 'Diptesh Pawar',
      email: 'diptesh@example.com',
    });
    expect(requestBody.get('avatar')).toBeInstanceOf(File);
    expect(mocks.notify).toHaveBeenCalledOnce();
  });
});
