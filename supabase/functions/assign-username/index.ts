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
    return jsonError(403, 'Only organization Admin/HR can assign usernames');
  }

  const body = await req.json().catch(() => null);
  const userId = typeof body?.userId === 'string' ? body.userId.trim() : '';
  const username = typeof body?.username === 'string' ? normalizeUsername(body.username) : '';
  if (!userId || !username) return jsonError(400, 'Employee and username are required');
  if (!isValidUsername(username)) return jsonError(400, 'Username must be 3-30 characters using letters, numbers, dots, underscores, or hyphens');

  const { data: target, error: targetError } = await adminClient
    .from('profiles')
    .select('id, organization_id, username')
    .eq('id', userId)
    .single();
  if (targetError || !target) return jsonError(404, 'Employee not found');
  if (target.organization_id !== callerProfile.organization_id) {
    return jsonError(403, 'You can only assign usernames within your organization');
  }

  const { data: duplicate, error: duplicateError } = await adminClient
    .from('profiles')
    .select('id')
    .eq('organization_id', target.organization_id)
    .eq('username', username)
    .neq('id', userId)
    .maybeSingle();
  if (duplicateError) {
    console.error('[ASSIGN-USERNAME] Username lookup failed:', duplicateError.message);
    return jsonError(500, 'Could not verify username availability');
  }
  if (duplicate) return jsonError(409, 'That username is already used in this organization');

  const [{ data: organization, error: organizationError }, { data: authUser, error: authUserError }] = await Promise.all([
    adminClient.from('organizations').select('org_code').eq('id', target.organization_id).single(),
    adminClient.auth.admin.getUserById(userId),
  ]);
  if (organizationError || !organization?.org_code) return jsonError(500, 'Organization login code is unavailable');
  if (authUserError || !authUser.user) return jsonError(404, 'Employee login account not found');

  const previousUsername = target.username;
  const { error: profileUpdateError } = await adminClient
    .from('profiles')
    .update({ username })
    .eq('id', userId);
  if (profileUpdateError) {
    if (profileUpdateError.code === '23505') return jsonError(409, 'That username is already used in this organization');
    console.error('[ASSIGN-USERNAME] Profile update failed:', profileUpdateError.message);
    return jsonError(500, 'Could not assign username');
  }

  const syntheticEmail = await usernameAuthEmail(organization.org_code, username);
  const { error: authUpdateError } = await adminClient.auth.admin.updateUserById(userId, {
    email: syntheticEmail,
    email_confirm: true,
  });
  if (authUpdateError) {
    const { error: rollbackError } = await adminClient
      .from('profiles')
      .update({ username: previousUsername })
      .eq('id', userId);
    if (rollbackError) console.error('[ASSIGN-USERNAME] Could not roll back username:', rollbackError.message);
    console.error('[ASSIGN-USERNAME] Auth identity update failed:', authUpdateError.message);
    return jsonError(400, 'Could not switch this account to username sign-in');
  }

  return new Response(
    JSON.stringify({ success: true, username }),
    { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
  );
}

function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ message }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

if (import.meta.main) Deno.serve(handler);
