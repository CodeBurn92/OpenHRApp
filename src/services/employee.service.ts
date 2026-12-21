
import { supabase, isSupabaseConfigured, getSupabaseStorageUrl } from './supabase';
import { apiClient, dedupe, resolveOrgId } from './api.client';
import { Employee } from '../types';
import { getDirectoryDepartment, getDirectoryDesignation } from '../utils/employeeDisplay';
import { createAvatarFile } from '../utils/avatarUpload';

let cachedEmployees: Employee[] | null = null;
let empCacheTimestamp = 0;
const EMP_CACHE_TTL = 2 * 60 * 1000;

const SUPABASE_FUNCTIONS_URL = import.meta.env.VITE_SUPABASE_URL
  ? `${import.meta.env.VITE_SUPABASE_URL}/functions/v1`
  : null;

async function postAuthenticatedFunction<T>(name: string, body: unknown): Promise<T> {
  if (!SUPABASE_FUNCTIONS_URL) throw new Error('Account service is not configured.');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');

  const res = await fetch(`${SUPABASE_FUNCTIONS_URL}/${name}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message || `Failed to call ${name}`);
  return json as T;
}

async function postAuthenticatedForm<T>(name: string, body: FormData): Promise<T> {
  if (!SUPABASE_FUNCTIONS_URL) throw new Error('Account service is not configured.');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');

  const res = await fetch(`${SUPABASE_FUNCTIONS_URL}/${name}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.access_token}` },
    body,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message || `Failed to call ${name}`);
  return json as T;
}

function mapProfileToEmployee(r: any): Employee {
  return {
    id: r.id,
    employeeId: r.employee_id || '',
    username: r.username || '',
    lineManagerId: r.line_manager_id || undefined,
    teamId: r.team_id || undefined,
    shiftId: r.shift_id || undefined,
    organizationId: r.organization_id,
    name: r.name || 'No Name',
    email: r.email || r.work_email || '',
    role: (r.role || 'EMPLOYEE').toUpperCase(),
    department: getDirectoryDepartment(r.department),
    designation: getDirectoryDesignation(r.designation),
    avatar: r.avatar ? getSupabaseStorageUrl('avatars', r.avatar) : undefined,
    joiningDate: r.joining_date || '',
    mobile: r.mobile || '',
    emergencyContact: r.emergency_contact || '',
    salary: r.salary || 0,
    status: r.status || 'ACTIVE',
    employmentType: r.employment_type || 'PERMANENT',
    location: r.location || '',
    workType: r.work_type || 'OFFICE',
    verified: !!r.verified,
  } as any;
}

export const employeeService = {
  clearCache() {
    cachedEmployees = null;
    empCacheTimestamp = 0;
  },

  async getEmployees(): Promise<Employee[]> {
    if (cachedEmployees && Date.now() - empCacheTimestamp < EMP_CACHE_TTL) return cachedEmployees;

    const orgId = await resolveOrgId();
    return dedupe(`employees:${orgId ?? 'none'}`, async () => {
      if (!isSupabaseConfigured()) {
        console.warn('[EmployeeService] Supabase not configured');
        return [];
      }
      try {
        let query = supabase
          .from('profiles')
          .select('*')
          .order('created', { ascending: false });

        if (orgId) query = query.eq('organization_id', orgId);

        const { data, error } = await query;
        if (error) throw error;

        console.log(`[EmployeeService] Fetched ${data?.length ?? 0} employees`);
        const result = (data ?? []).map(mapProfileToEmployee);
        cachedEmployees = result;
        empCacheTimestamp = Date.now();
        return result;
      } catch (e: any) {
        console.error('[EmployeeService] Failed to fetch employees:', e?.message || e);
        return [];
      }
    });
  },

  async addEmployee(emp: Partial<Employee>) {
    if (!isSupabaseConfigured() || !SUPABASE_FUNCTIONS_URL) return;

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('Not authenticated');

    const formData = new FormData();
    if (emp.email)       formData.append('email', emp.email);
    if ((emp as any).password) formData.append('password', (emp as any).password);
    if (emp.name)        formData.append('name', emp.name);
    if (emp.role)        formData.append('role', emp.role.toUpperCase());
    if (emp.department)  formData.append('department', emp.department);
    if (emp.designation) formData.append('designation', emp.designation);
    if (emp.employeeId)  formData.append('employeeId', emp.employeeId);
    if (emp.lineManagerId) formData.append('lineManagerId', emp.lineManagerId);
    if (emp.teamId)      formData.append('teamId', emp.teamId);
    if (emp.shiftId)     formData.append('shiftId', emp.shiftId);
    if (emp.mobile)      formData.append('mobile', emp.mobile);
    if (emp.joiningDate) formData.append('joiningDate', emp.joiningDate);

    // Avatar: validate and convert to WebP where supported.
    if (emp.avatar && typeof emp.avatar === 'string' && emp.avatar.startsWith('data:')) {
      const avatarFile = await createAvatarFile(emp.avatar);
      formData.append('avatar', avatarFile, avatarFile.name);
    }

    const res = await fetch(`${SUPABASE_FUNCTIONS_URL}/create-employee`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.access_token}` },
      body: formData,
    });

    const json = await res.json();
    if (!res.ok) throw new Error(json.message || 'Failed to create employee');

    employeeService.clearCache();
    apiClient.notify();
  },

  async createEmployeeInvite(emp: Partial<Employee>): Promise<{ url: string; expiresAt: string }> {
    const formData = new FormData();
    formData.append('employeeData', JSON.stringify({
      name: emp.name,
      email: emp.email,
      role: emp.role,
      department: emp.department,
      designation: emp.designation,
      employeeId: emp.employeeId,
      lineManagerId: emp.lineManagerId,
      teamId: emp.teamId,
      shiftId: emp.shiftId,
      mobile: emp.mobile,
      joiningDate: emp.joiningDate,
      employmentType: emp.employmentType,
      workType: emp.workType,
      location: emp.location,
      emergencyContact: emp.emergencyContact,
      salary: emp.salary,
    }));
    if (typeof emp.avatar === 'string' && emp.avatar.startsWith('data:')) {
      const avatarFile = await createAvatarFile(emp.avatar);
      formData.append('avatar', avatarFile, avatarFile.name);
    }

    const result = await postAuthenticatedForm<{ token: string; expiresAt: string }>(
      'create-employee-invite',
      formData,
    );
    const url = new URL('/login', window.location.origin);
    url.searchParams.set('employeeInvite', result.token);
    return { url: url.toString(), expiresAt: result.expiresAt };
  },

  async updateProfile(
    id: string,
    updates: Partial<Employee> | any,
    options: { useAdminProfileFunction?: boolean } = {},
  ) {
    if (!isSupabaseConfigured()) return;

    const username = typeof updates.username === 'string' ? updates.username.trim() : '';
    if (username) {
      await postAuthenticatedFunction('assign-username', { userId: id, username });
    }

    const payload: any = {};
    if (updates.name !== undefined)        payload.name = updates.name;
    if (updates.role !== undefined)        payload.role = updates.role.toUpperCase();
    if (updates.department !== undefined)  payload.department = updates.department;
    if (updates.designation !== undefined) payload.designation = updates.designation;
    if (updates.employeeId !== undefined)  payload.employee_id = updates.employeeId;
    if (updates.mobile !== undefined)      payload.mobile = updates.mobile;
    if (updates.joiningDate !== undefined) payload.joining_date = updates.joiningDate;
    if (updates.employmentType !== undefined) payload.employment_type = updates.employmentType;
    if (updates.workType !== undefined)    payload.work_type = updates.workType;
    if (updates.salary !== undefined)      payload.salary = updates.salary;
    if (updates.location !== undefined)    payload.location = updates.location;
    if (updates.emergencyContact !== undefined) payload.emergency_contact = updates.emergencyContact;

    const lmId = updates.lineManagerId ?? updates.line_manager_id;
    if (lmId !== undefined) payload.line_manager_id = lmId === '' ? null : lmId;

    const tId = updates.teamId ?? updates.team_id;
    if (tId !== undefined) payload.team_id = tId === '' ? null : tId;

    const sId = updates.shiftId ?? updates.shift_id;
    if (sId !== undefined) payload.shift_id = sId === '' ? null : sId;

    let avatarFile: File | null = null;
    if (updates.avatar && typeof updates.avatar === 'string' && updates.avatar.startsWith('data:')) {
      avatarFile = await createAvatarFile(updates.avatar);
    }

    if (updates.password) {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user?.email) {
        throw new Error('No active session. Please log in again.');
      }

      if (id === session.user.id) {
        if (updates.oldPassword) {
          const { error: signInError } = await supabase.auth.signInWithPassword({
            email: session.user.email,
            password: updates.oldPassword,
          });
          if (signInError) {
            throw new Error('Current password is incorrect.');
          }
        }

        const { error: updateError } = await supabase.auth.updateUser({
          password: updates.password,
        });
        if (updateError) throw updateError;
      } else {
        if (!SUPABASE_FUNCTIONS_URL) {
          throw new Error('Password reset service is not configured.');
        }

        const res = await fetch(`${SUPABASE_FUNCTIONS_URL}/admin-reset-password`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ userId: id, password: updates.password }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.message || 'Failed to reset employee password');
      }
    }

    if (Object.keys(payload).length > 0 || avatarFile) {
      if (avatarFile) {
        const formData = new FormData();
        formData.append('userId', id);
        formData.append('updates', JSON.stringify(payload));
        formData.append('avatar', avatarFile, avatarFile.name);
        await postAuthenticatedForm('update-employee-profile', formData);
      } else if (options.useAdminProfileFunction) {
        await postAuthenticatedFunction('update-employee-profile', { userId: id, updates: payload });
      } else {
        const { data, error } = await supabase
          .from('profiles')
          .update(payload)
          .eq('id', id)
          .select('id')
          .maybeSingle();
        if (error) throw error;
        if (!data) throw new Error('Profile was not updated. Confirm that you have permission to edit it.');
      }
    }

    employeeService.clearCache();
    apiClient.notify();
  },

  async deleteEmployee(id: string) {
    if (!isSupabaseConfigured() || !SUPABASE_FUNCTIONS_URL) return;

    // Use the Edge Function so the auth.users record is also deleted.
    // The client-side profiles.delete() only removes the profiles row;
    // the FK cascade only works auth→profiles, not profiles→auth.
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('Not authenticated');

    const res = await fetch(`${SUPABASE_FUNCTIONS_URL}/delete-employee`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ userId: id }),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.message || 'Failed to delete employee');

    employeeService.clearCache();
    apiClient.notify();
  },

  async offboardEmployee(id: string) {
    if (!isSupabaseConfigured() || !SUPABASE_FUNCTIONS_URL) return;

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('Not authenticated');

    const res = await fetch(`${SUPABASE_FUNCTIONS_URL}/admin-offboard-employee`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ userId: id, action: 'offboard' }),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.message || 'Failed to offboard employee');

    employeeService.clearCache();
    apiClient.notify();
  },

  async reactivateEmployee(id: string) {
    if (!isSupabaseConfigured() || !SUPABASE_FUNCTIONS_URL) return;

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('Not authenticated');

    const res = await fetch(`${SUPABASE_FUNCTIONS_URL}/admin-offboard-employee`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ userId: id, action: 'reactivate' }),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.message || 'Failed to reactivate employee');

    employeeService.clearCache();
    apiClient.notify();
  },
};
