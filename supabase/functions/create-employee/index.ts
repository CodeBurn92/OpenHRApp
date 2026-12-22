// OpenHRApp — Create an employee profile without creating an Auth account.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { validateAvatarFile } from '../_shared/avatar.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const allowedEmploymentTypes = new Set(['PERMANENT', 'CONTRACT', 'TEMPORARY']);
const allowedWorkTypes = new Set(['OFFICE', 'FIELD']);

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonError(405, 'Method not allowed');

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonError(500, 'Employee profile service is not configured');
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return jsonError(401, 'Missing Authorization header');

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
    if (!['ADMIN', 'HR'].includes(callerProfile.role) || !callerProfile.organization_id) {
      return jsonError(403, 'Only organization Admin/HR can create employee profiles');
    }

    const { body, avatarFile } = await readRequestBody(req);
    if (!body) return jsonError(400, 'Invalid employee profile');

    const name = stringValue(body.name);
    const email = stringValue(body.email).toLowerCase();
    const requestedRole = stringValue(body.role).toUpperCase();
    const employeeIdInput = stringValue(body.employeeId);
    const lineManagerId = stringValue(body.lineManagerId);
    const teamId = stringValue(body.teamId);
    const shiftId = stringValue(body.shiftId);
    const joiningDate = stringValue(body.joiningDate);
    const employmentType = stringValue(body.employmentType) || 'PERMANENT';
    const workType = stringValue(body.workType) || 'OFFICE';
    const salary = body.salary == null || body.salary === '' ? 0 : Number(body.salary);

    if (!name || name.length > 120) return jsonError(400, 'Enter an employee name (up to 120 characters)');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonError(400, 'Enter a valid contact email or leave it blank');
    }
    if (body.username || body.password) {
      return jsonError(400, 'Login credentials cannot be created with an employee profile');
    }
    if (requestedRole && requestedRole !== 'EMPLOYEE') {
      return jsonError(400, 'New employee profiles do not include application login roles');
    }
    if (employeeIdInput.length > 80) return jsonError(400, 'Employee ID must be 80 characters or fewer');
    if (lineManagerId && !uuidPattern.test(lineManagerId)) return jsonError(400, 'Invalid Reports To selection');
    if (teamId && !uuidPattern.test(teamId)) return jsonError(400, 'Invalid team selection');
    if (shiftId && !uuidPattern.test(shiftId)) return jsonError(400, 'Invalid shift selection');
    if (joiningDate && !/^\d{4}-\d{2}-\d{2}$/.test(joiningDate)) return jsonError(400, 'Invalid joining date');
    if (!allowedEmploymentTypes.has(employmentType)) return jsonError(400, 'Invalid employment type');
    if (!allowedWorkTypes.has(workType)) return jsonError(400, 'Invalid work type');
    if (!Number.isFinite(salary) || salary < 0) return jsonError(400, 'Salary must be a non-negative number');

    const organizationId = callerProfile.organization_id;
    if (teamId) {
      const { data: team, error } = await adminClient
        .from('teams')
        .select('id')
        .eq('id', teamId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (error) {
        console.error('[CREATE-EMPLOYEE-PROFILE] Team lookup failed:', error.message);
        return jsonError(500, 'Could not validate the selected team');
      }
      if (!team) return jsonError(400, 'The selected team must belong to your organization');
    }
    if (shiftId) {
      const { data: shift, error } = await adminClient
        .from('shifts')
        .select('id')
        .eq('id', shiftId)
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (error) {
        console.error('[CREATE-EMPLOYEE-PROFILE] Shift lookup failed:', error.message);
        return jsonError(500, 'Could not validate the selected shift');
      }
      if (!shift) return jsonError(400, 'The selected shift must belong to your organization');
    }
    if (lineManagerId) {
      const { data: manager, error } = await adminClient
        .from('profiles')
        .select('id, status')
        .eq('id', lineManagerId)
        .eq('organization_id', organizationId)
        .not('auth_user_id', 'is', null)
        .maybeSingle();
      if (error) {
        console.error('[CREATE-EMPLOYEE-PROFILE] Manager lookup failed:', error.message);
        return jsonError(500, 'Could not validate the selected manager');
      }
      if (!manager || manager.status === 'INACTIVE') {
        return jsonError(400, 'Reports To must be an active employee with login access');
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

    const profileId = crypto.randomUUID();
    const employeeId = employeeIdInput || `EMP-${new Date().getUTCFullYear()}-${profileId.replace(/-/g, '').slice(0, 12).toUpperCase()}`;
    let avatarPath: string | null = null;
    if (avatarFile && avatarExtension) {
      avatarPath = `${profileId}/${crypto.randomUUID()}.${avatarExtension}`;
      const { error } = await adminClient.storage
        .from('avatars')
        .upload(avatarPath, avatarFile, { upsert: false, contentType: avatarFile.type });
      if (error) {
        console.error('[CREATE-EMPLOYEE-PROFILE] Avatar upload failed:', error.message);
        return jsonError(400, 'Could not upload the profile image. Please try another image.');
      }
    }

    const { data: profile, error: insertError } = await adminClient
      .from('profiles')
      .insert({
        id: profileId,
        auth_user_id: null,
        organization_id: organizationId,
        name,
        email: email || null,
        username: null,
        role: 'EMPLOYEE',
        employee_id: employeeId,
        department: nullableString(body.department),
        designation: nullableString(body.designation),
        line_manager_id: lineManagerId || null,
        team_id: teamId || null,
        shift_id: shiftId || null,
        mobile: nullableString(body.mobile),
        joining_date: joiningDate || null,
        employment_type: employmentType,
        work_type: workType,
        location: nullableString(body.location),
        emergency_contact: nullableString(body.emergencyContact),
        salary,
        avatar: avatarPath,
        verified: true,
        status: 'ACTIVE',
      })
      .select('id')
      .single();

    if (insertError || !profile) {
      if (avatarPath) {
        const { error: cleanupError } = await adminClient.storage.from('avatars').remove([avatarPath]);
        if (cleanupError) console.error('[CREATE-EMPLOYEE-PROFILE] Avatar cleanup failed:', cleanupError.message);
      }
      console.error('[CREATE-EMPLOYEE-PROFILE] Profile insert failed:', insertError?.message || 'No profile returned');
      return jsonError(400, 'Could not create employee profile');
    }

    return new Response(
      JSON.stringify({ success: true, profileId: profile.id, employeeId }),
      { status: 201, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (error) {
    console.error('[CREATE-EMPLOYEE-PROFILE] Unexpected error:', error);
    return jsonError(500, 'Could not create employee profile');
  }
}

async function readRequestBody(req: Request): Promise<{ body: Record<string, unknown> | null; avatarFile: File | null }> {
  if (req.headers.get('content-type')?.includes('multipart/form-data')) {
    try {
      const formData = await req.formData();
      const employeeData = formData.get('employeeData');
      if (typeof employeeData !== 'string') return { body: null, avatarFile: null };
      const parsed: unknown = JSON.parse(employeeData);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { body: null, avatarFile: null };
      }
      const file = formData.get('avatar');
      return {
        body: parsed as Record<string, unknown>,
        avatarFile: file instanceof File ? file : null,
      };
    } catch {
      return { body: null, avatarFile: null };
    }
  }

  const parsed: unknown = await req.json().catch(() => null);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { body: null, avatarFile: null };
  }
  return { body: parsed as Record<string, unknown>, avatarFile: null };
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function nullableString(value: unknown): string | null {
  return stringValue(value) || null;
}

function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ message }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

if (import.meta.main) Deno.serve(handler);
