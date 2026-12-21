import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isValidUsername, normalizeUsername, usernameAuthEmail } from '../_shared/username.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonError(405, 'Method not allowed');

  const body = await req.json().catch(() => null);
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  const username = typeof body?.username === 'string' ? normalizeUsername(body.username) : '';
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!token || !name || !username || !password) return jsonError(400, 'Invitation, name, username, and password are required');
  if (!isValidUsername(username)) return jsonError(400, 'Username must be 3-30 characters using letters, numbers, dots, underscores, or hyphens');
  if (password.length < 8) return jsonError(400, 'Password must be at least 8 characters');

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const adminClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');

  const { data: invite, error: inviteError } = await adminClient
    .from('employee_invites')
    .select('id, organization_id, employee_data, expires_at')
    .eq('token_hash', tokenHash)
    .is('redeemed_at', null)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();
  if (inviteError || !invite) return jsonError(400, 'This invitation is invalid, expired, or already used');

  const employeeData = invite.employee_data as Record<string, unknown>;
  const [{ data: organization, error: organizationError }, { data: existingUser, error: usernameError }] = await Promise.all([
    adminClient.from('organizations').select('org_code').eq('id', invite.organization_id).single(),
    adminClient.from('profiles').select('id').eq('organization_id', invite.organization_id).eq('username', username).maybeSingle(),
  ]);
  if (organizationError || !organization?.org_code) return jsonError(400, 'This invitation is no longer valid');
  if (usernameError) {
    console.error('[ACCEPT-EMPLOYEE-INVITE] Username lookup failed:', usernameError.message);
    return jsonError(500, 'Could not verify username availability');
  }
  if (existingUser) return jsonError(409, 'That username is already used in this organization');

  const email = await usernameAuthEmail(organization.org_code, username);
  const { data: authData, error: createError } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name, username },
  });
  if (createError || !authData.user) {
    const message = createError?.message || 'Account creation failed';
    const status = /already|duplicate|registered/i.test(message) ? 409 : 400;
    return jsonError(status, status === 409 ? 'That username is already used in this organization' : message);
  }

  const profile = {
    id: authData.user.id,
    organization_id: invite.organization_id,
    username,
    name,
    email: employeeData.email || null,
    role: employeeData.role || 'EMPLOYEE',
    employee_id: employeeData.employee_id || null,
    department: employeeData.department || null,
    designation: employeeData.designation || null,
    line_manager_id: employeeData.line_manager_id || null,
    team_id: employeeData.team_id || null,
    shift_id: employeeData.shift_id || null,
    mobile: employeeData.mobile || null,
    joining_date: employeeData.joining_date || null,
    employment_type: employeeData.employment_type || 'PERMANENT',
    work_type: employeeData.work_type || 'OFFICE',
    location: employeeData.location || null,
    emergency_contact: employeeData.emergency_contact || null,
    salary: employeeData.salary || 0,
    verified: true,
    status: 'ACTIVE',
  };

  const { error: profileError } = await adminClient
    .from('profiles')
    .upsert(profile, { onConflict: 'id' });
  if (profileError) {
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(authData.user.id);
    if (deleteError) console.error('[ACCEPT-EMPLOYEE-INVITE] Could not roll back Auth user:', deleteError.message);
    if (profileError.code === '23505') return jsonError(409, 'That username is already used in this organization');
    console.error('[ACCEPT-EMPLOYEE-INVITE] Profile creation failed:', profileError.message);
    return jsonError(500, 'Could not create employee profile');
  }

  const { data: claimedInvite, error: claimError } = await adminClient
    .from('employee_invites')
    .update({ redeemed_at: new Date().toISOString() })
    .eq('id', invite.id)
    .is('redeemed_at', null)
    .gt('expires_at', new Date().toISOString())
    .select('id')
    .maybeSingle();

  if (claimError || !claimedInvite) {
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(authData.user.id);
    if (deleteError) console.error('[ACCEPT-EMPLOYEE-INVITE] Could not roll back unused account:', deleteError.message);
    return jsonError(409, 'This invitation was already used or expired. Ask Admin/HR for a new link.');
  }

  return new Response(
    JSON.stringify({ success: true, username, orgCode: organization.org_code }),
    { status: 201, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
  );
}

function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ message }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

if (import.meta.main) Deno.serve(handler);
