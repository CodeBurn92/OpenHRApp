import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isAvatarPathForUser, validateAvatarFile } from '../_shared/avatar.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const profileFields = new Set([
  'name',
  'email',
  'role',
  'department',
  'designation',
  'employee_id',
  'mobile',
  'joining_date',
  'employment_type',
  'work_type',
  'salary',
  'location',
  'emergency_contact',
  'line_manager_id',
  'team_id',
  'shift_id',
]);

const textFields = new Set([
  'name',
  'department',
  'designation',
  'employee_id',
  'mobile',
  'joining_date',
  'employment_type',
  'work_type',
  'location',
  'emergency_contact',
  'line_manager_id',
  'team_id',
  'shift_id',
]);

const allowedRoles = new Set(['EMPLOYEE', 'MANAGER', 'TEAM_LEAD', 'MANAGEMENT', 'HR', 'ADMIN']);
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonError(405, 'Method not allowed');

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return jsonError(401, 'Missing Authorization header');

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonError(500, 'Employee profile service is not configured');
  }

  try {
    const anonClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user: caller }, error: authError } = await anonClient.auth.getUser();
    if (authError || !caller) return jsonError(401, 'Invalid token');

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: callerProfile, error: callerError } = await adminClient
      .from('profiles')
      .select('role, organization_id')
      .eq('id', caller.id)
      .maybeSingle();
    if (callerError || !callerProfile) return jsonError(403, 'Caller profile not found');
    if (!callerProfile.organization_id) return jsonError(403, 'Caller is not assigned to an organization');
    const canManageOrganizationProfiles = ['ADMIN', 'HR'].includes(callerProfile.role);

    let body: Record<string, unknown> | null = null;
    let avatarFile: File | null = null;
    if (req.headers.get('content-type')?.includes('multipart/form-data')) {
      try {
        const formData = await req.formData();
        const updatesValue = formData.get('updates');
        if (typeof updatesValue !== 'string') return jsonError(400, 'Invalid profile update');
        const parsedUpdates = JSON.parse(updatesValue);
        if (!parsedUpdates || typeof parsedUpdates !== 'object' || Array.isArray(parsedUpdates)) {
          return jsonError(400, 'Invalid profile update');
        }
        body = {
          userId: formData.get('userId'),
          updates: parsedUpdates,
        };
        const file = formData.get('avatar');
        if (file instanceof File) avatarFile = file;
      } catch {
        return jsonError(400, 'Invalid profile update');
      }
    } else {
      const parsed = await req.json().catch(() => null);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      }
    }
    if (!body) return jsonError(400, 'Invalid profile update');

    const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
    if (!uuidPattern.test(userId)) return jsonError(400, 'Invalid employee ID');
    if (!body.updates || typeof body.updates !== 'object' || Array.isArray(body.updates)) {
      return jsonError(400, 'Profile fields are required');
    }

    const { data: target, error: targetError } = await adminClient
      .from('profiles')
      .select('id, organization_id, role, avatar, auth_user_id')
      .eq('id', userId)
      .maybeSingle();
    if (targetError) {
      console.error('[UPDATE-EMPLOYEE-PROFILE] Target lookup failed:', targetError.message);
      return jsonError(500, 'Could not load employee profile');
    }
    if (!target) return jsonError(404, 'Employee not found');
    if (target.organization_id !== callerProfile.organization_id) {
      return jsonError(403, 'You can only update employees in your organization');
    }

    const updates = body.updates as Record<string, unknown>;
    const personalSelfUpdateFields = new Set([
      'name',
      'email',
      'mobile',
      'location',
      'emergency_contact',
    ]);
    const selfUpdateAllowed = caller.id === userId
      && Object.keys(updates).every(field => personalSelfUpdateFields.has(field));
    if (!canManageOrganizationProfiles && !selfUpdateAllowed) {
      return jsonError(403, 'Only organization Admin/HR can update employee profiles');
    }

    const payload: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(updates)) {
      if (!profileFields.has(field)) return jsonError(400, `Unsupported profile field: ${field}`);

      if (field === 'email') {
        if (value !== null && typeof value !== 'string') return jsonError(400, 'Invalid contact email');
        const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return jsonError(400, 'Enter a valid contact email or leave it blank');
        }
        payload.email = email || null;
        continue;
      }

      if (field === 'role') {
        if (typeof value !== 'string' || !allowedRoles.has(value.trim().toUpperCase())) {
          return jsonError(400, 'Invalid employee role');
        }
        const role = value.trim().toUpperCase();
        const currentRole = String(target.role || '').toUpperCase();
        if (!target.auth_user_id && role !== 'EMPLOYEE') {
          return jsonError(400, 'Directory-only profiles must remain employees without login roles');
        }
        if (role !== currentRole) {
          if (userId === caller.id) return jsonError(403, 'You cannot change your own role');
          if (callerProfile.role === 'HR' && ['ADMIN', 'HR'].some(item => item === role || item === currentRole)) {
            return jsonError(403, 'HR cannot assign or remove the Admin or HR role');
          }
          payload.role = role;
        }
        continue;
      }

      if (field === 'salary') {
        if (value !== null && (typeof value !== 'number' || !Number.isFinite(value))) {
          return jsonError(400, 'Salary must be a valid number');
        }
        payload.salary = value;
        continue;
      }

      if (textFields.has(field)) {
        if (value !== null && typeof value !== 'string') {
          return jsonError(400, `Invalid value for ${field}`);
        }
        payload[field] = typeof value === 'string'
          ? (value.trim() || (['line_manager_id', 'team_id', 'shift_id'].includes(field) ? null : ''))
          : null;
      }
    }
    let avatarExtension: string | null = null;
    if (avatarFile) {
      try {
        avatarExtension = await validateAvatarFile(avatarFile);
      } catch (error) {
        return jsonError(400, error instanceof Error ? error.message : 'Invalid profile image');
      }
    }
    if (Object.keys(payload).length === 0 && !avatarFile) {
      return jsonError(400, 'No supported profile fields to update');
    }

    const organizationId = callerProfile.organization_id;
    const managerId = payload.line_manager_id;
    if (typeof managerId === 'string') {
      const { data: manager, error: managerError } = await adminClient
        .from('profiles')
        .select('id, auth_user_id, status')
        .eq('id', managerId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (managerError) {
        console.error('[UPDATE-EMPLOYEE-PROFILE] line_manager_id lookup failed:', managerError.message);
        return jsonError(500, 'Could not validate employee profile references');
      }
      if (!manager) return jsonError(400, 'Reports To must belong to your organization');
      if (!manager.auth_user_id || manager.status === 'INACTIVE') {
        return jsonError(400, 'Reports To must be an active employee with login access');
      }
    }

    for (const [field, table] of [
      ['team_id', 'teams'],
      ['shift_id', 'shifts'],
    ] as const) {
      const referenceId = payload[field];
      if (typeof referenceId !== 'string') continue;
      const { data: reference, error: referenceError } = await adminClient
        .from(table)
        .select('id')
        .eq('id', referenceId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (referenceError) {
        console.error(`[UPDATE-EMPLOYEE-PROFILE] ${field} lookup failed:`, referenceError.message);
        return jsonError(500, 'Could not validate employee profile references');
      }
      if (!reference) return jsonError(400, 'Team, shift, and manager must belong to your organization');
    }

    let avatarPath: string | null = null;
    if (avatarFile && avatarExtension) {
      avatarPath = `${userId}/${crypto.randomUUID()}.${avatarExtension}`;
      const { error: avatarUploadError } = await adminClient.storage
        .from('avatars')
        .upload(avatarPath, avatarFile, { upsert: false, contentType: avatarFile.type });
      if (avatarUploadError) {
        console.error('[UPDATE-EMPLOYEE-PROFILE] Avatar upload failed:', avatarUploadError.message);
        return jsonError(400, 'Could not upload the profile image. Please try another image.');
      }
      payload.avatar = avatarPath;
    }

    const { data: updated, error: updateError } = await adminClient
      .from('profiles')
      .update(payload)
      .eq('id', userId)
      .eq('organization_id', organizationId)
      .select('id')
      .maybeSingle();
    if (updateError) {
      console.error('[UPDATE-EMPLOYEE-PROFILE] Update failed:', updateError.message);
      if (avatarPath) {
        const { error: cleanupError } = await adminClient.storage.from('avatars').remove([avatarPath]);
        if (cleanupError) console.error('[UPDATE-EMPLOYEE-PROFILE] Unreferenced avatar cleanup failed:', cleanupError.message);
      }
      return jsonError(400, `Could not update employee profile: ${updateError.message}`);
    }
    if (!updated) {
      if (avatarPath) {
        const { error: cleanupError } = await adminClient.storage.from('avatars').remove([avatarPath]);
        if (cleanupError) console.error('[UPDATE-EMPLOYEE-PROFILE] Unreferenced avatar cleanup failed:', cleanupError.message);
      }
      return jsonError(404, 'Employee profile was not updated');
    }

    if (avatarPath && isAvatarPathForUser(target.avatar, userId) && target.avatar !== avatarPath) {
      const { error: cleanupError } = await adminClient.storage.from('avatars').remove([target.avatar]);
      if (cleanupError) console.warn('[UPDATE-EMPLOYEE-PROFILE] Replaced avatar cleanup failed:', cleanupError.message);
    }

    return new Response(
      JSON.stringify({ success: true, userId, avatar: avatarPath || target.avatar || null }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (error) {
    console.error('[UPDATE-EMPLOYEE-PROFILE] Unexpected error:', error);
    return jsonError(500, 'Could not update employee profile');
  }
}

function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ message }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

if (import.meta.main) Deno.serve(handler);
