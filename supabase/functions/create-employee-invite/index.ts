import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { validateAvatarFile } from '../_shared/avatar.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const allowedRoles = ['EMPLOYEE', 'MANAGER', 'TEAM_LEAD', 'MANAGEMENT', 'HR', 'ADMIN'];

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonError(405, 'Method not allowed');

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return jsonError(401, 'Missing Authorization header');

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonClient = createClient(
    supabaseUrl,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data: { user: caller }, error: authError } = await anonClient.auth.getUser();
  if (authError || !caller) return jsonError(401, 'Invalid token');

  const adminClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: callerProfile, error: callerError } = await adminClient
    .from('profiles')
    .select('role, organization_id')
    .eq('id', caller.id)
    .single();

  if (callerError || !callerProfile) return jsonError(403, 'Caller profile not found');
  if (!['ADMIN', 'HR'].includes(callerProfile.role) || !callerProfile.organization_id) {
    return jsonError(403, 'Only organization Admin/HR can create employee invitations');
  }

  let body: Record<string, unknown> | null = null;
  let avatarFile: File | null = null;
  if (req.headers.get('content-type')?.includes('multipart/form-data')) {
    try {
      const formData = await req.formData();
      const employeeData = formData.get('employeeData');
      if (typeof employeeData !== 'string') return jsonError(400, 'Invalid invitation details');
      const parsed = JSON.parse(employeeData);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return jsonError(400, 'Invalid invitation details');
      }
      body = parsed as Record<string, unknown>;
      const file = formData.get('avatar');
      if (file instanceof File) avatarFile = file;
    } catch {
      return jsonError(400, 'Invalid invitation details');
    }
  } else {
    const parsed = await req.json().catch(() => null);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      body = parsed as Record<string, unknown>;
    }
  }
  if (!body || typeof body !== 'object') return jsonError(400, 'Invalid invitation details');
  let avatarExtension: string | null = null;
  if (avatarFile) {
    try {
      avatarExtension = await validateAvatarFile(avatarFile);
    } catch (error) {
      return jsonError(400, error instanceof Error ? error.message : 'Invalid profile image');
    }
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const role = typeof body.role === 'string' ? body.role.trim().toUpperCase() : 'EMPLOYEE';
  const employeeId = typeof body.employeeId === 'string' ? body.employeeId.trim() : '';
  if (!name) return jsonError(400, 'Employee name is required');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonError(400, 'Enter a valid contact email or leave it blank');
  if (!allowedRoles.includes(role)) return jsonError(400, 'Invalid employee role');
  if (callerProfile.role === 'HR' && ['ADMIN', 'HR'].includes(role)) {
    return jsonError(403, 'HR can invite employees or managers, but cannot create Admin/HR accounts');
  }

  const employeeData: Record<string, unknown> = {
    name,
    email: email || null,
    role,
    employee_id: employeeId || null,
    department: stringValue(body.department),
    designation: stringValue(body.designation),
    line_manager_id: stringValue(body.lineManagerId) || null,
    team_id: stringValue(body.teamId) || null,
    shift_id: stringValue(body.shiftId) || null,
    mobile: stringValue(body.mobile),
    joining_date: stringValue(body.joiningDate) || null,
    employment_type: stringValue(body.employmentType) || 'PERMANENT',
    work_type: stringValue(body.workType) || 'OFFICE',
    location: stringValue(body.location),
    emergency_contact: stringValue(body.emergencyContact),
    salary: Number.isFinite(Number(body.salary)) ? Number(body.salary) : 0,
  };

  const [teamResult, shiftResult, managerResult] = await Promise.all([
    employeeData.team_id
      ? adminClient.from('teams').select('id').eq('id', employeeData.team_id).eq('organization_id', callerProfile.organization_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    employeeData.shift_id
      ? adminClient.from('shifts').select('id').eq('id', employeeData.shift_id).eq('organization_id', callerProfile.organization_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    employeeData.line_manager_id
      ? adminClient.from('profiles').select('id').eq('id', employeeData.line_manager_id).eq('organization_id', callerProfile.organization_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if ((employeeData.team_id && !teamResult.data) || (employeeData.shift_id && !shiftResult.data) || (employeeData.line_manager_id && !managerResult.data)) {
    return jsonError(400, 'Team, shift, or manager must belong to your organization');
  }

  const tokenBytes = new Uint8Array(32);
  crypto.getRandomValues(tokenBytes);
  const token = Array.from(tokenBytes, byte => byte.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const inviteId = crypto.randomUUID();
  const avatarStagingPath = avatarFile && avatarExtension
    ? `invites/${inviteId}/${crypto.randomUUID()}.${avatarExtension}`
    : null;

  if (avatarFile && avatarStagingPath) {
    const { error: uploadError } = await adminClient.storage
      .from('avatars')
      .upload(avatarStagingPath, avatarFile, { upsert: false, contentType: avatarFile.type });
    if (uploadError) {
      console.error('[CREATE-EMPLOYEE-INVITE] Profile image upload failed:', uploadError.message);
      return jsonError(400, 'Could not upload the profile image. Please try another image.');
    }
    employeeData.avatar_staging_path = avatarStagingPath;
  }

  const { error: insertError } = await adminClient.from('employee_invites').insert({
    id: inviteId,
    organization_id: callerProfile.organization_id,
    token_hash: tokenHash,
    employee_data: employeeData,
    created_by: caller.id,
    expires_at: expiresAt,
  });
  if (insertError) {
    console.error('[CREATE-EMPLOYEE-INVITE] Failed to create invitation:', insertError.message);
    if (avatarStagingPath) {
      const { error: cleanupError } = await adminClient.storage.from('avatars').remove([avatarStagingPath]);
      if (cleanupError) console.error('[CREATE-EMPLOYEE-INVITE] Staged profile image cleanup failed:', cleanupError.message);
    }
    return jsonError(500, 'Could not create employee invitation');
  }

  return new Response(
    JSON.stringify({ token, expiresAt }),
    { status: 201, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
  );
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ message }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

if (import.meta.main) Deno.serve(handler);
