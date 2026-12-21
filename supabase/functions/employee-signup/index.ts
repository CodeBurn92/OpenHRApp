import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isValidUsername, normalizeUsername, usernameAuthEmail } from '../_shared/username.ts';
import { generateOfficialEmployeeId } from '../_shared/officialEmployeeId.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonError(405, 'Method not allowed');

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) return jsonError(500, 'Account service is not configured');

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return jsonError(400, 'Invalid request');

  const adminClient = createClient(supabaseUrl, serviceRoleKey);
  if (body.action === 'list-organizations') {
    const { data, error } = await adminClient
      .from('organizations')
      .select('id, name, country, is_demo, subscription_status')
      .neq('subscription_status', 'SUSPENDED')
      .order('name', { ascending: true });

    if (error) {
      console.error('[EMPLOYEE-SIGNUP] Organization lookup failed:', error.message);
      return jsonError(500, 'Could not load organizations');
    }

    const organizations = (data ?? [])
      .filter(organization => organization.is_demo !== true)
      .map(({ id, name, country }) => ({ id, name, country: country || '' }));
    return jsonResponse(200, { organizations });
  }

  if (body.action !== 'create-account') return jsonError(400, 'Invalid signup action');

  const organizationId = typeof body.organizationId === 'string' ? body.organizationId.trim() : '';
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const username = typeof body.username === 'string' ? normalizeUsername(body.username) : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!uuidPattern.test(organizationId)) return jsonError(400, 'Choose a valid organization');
  if (!name || name.length > 120) return jsonError(400, 'Enter your name (up to 120 characters)');
  if (!isValidUsername(username)) {
    return jsonError(400, 'Username must be 3-30 characters using letters, numbers, dots, underscores, or hyphens');
  }
  if (password.length < 8 || password.length > 128) {
    return jsonError(400, 'Password must be 8-128 characters');
  }

  const { data: organization, error: organizationError } = await adminClient
    .from('organizations')
    .select('id, is_demo, subscription_status')
    .eq('id', organizationId)
    .maybeSingle();
  if (organizationError) {
    console.error('[EMPLOYEE-SIGNUP] Organization validation failed:', organizationError.message);
    return jsonError(500, 'Could not verify the selected organization');
  }
  if (!organization || organization.is_demo || organization.subscription_status === 'SUSPENDED') {
    return jsonError(400, 'This organization is not available for signup');
  }

  const { data: existingUser, error: usernameError } = await adminClient
    .from('profiles')
    .select('id')
    .eq('username', username)
    .maybeSingle();
  if (usernameError) {
    console.error('[EMPLOYEE-SIGNUP] Username lookup failed:', usernameError.message);
    return jsonError(500, 'Could not verify username availability');
  }
  if (existingUser) return jsonError(409, 'That username is already used');

  const email = await usernameAuthEmail(username);
  const { data: authData, error: createError } = await adminClient.auth.admin.createUser({
    email,
    password,
    // Keep the synthetic email unconfirmed so the profile self-verification path cannot bypass approval.
    email_confirm: false,
    user_metadata: { name, username },
  });
  if (createError || !authData.user) {
    const message = createError?.message || 'Account creation failed';
    const status = /already|duplicate|registered/i.test(message) ? 409 : 400;
    return jsonError(status, status === 409 ? 'That username is already used' : 'Could not create employee account');
  }

  const { error: profileError } = await adminClient
    .from('profiles')
    .upsert({
      id: authData.user.id,
      organization_id: organization.id,
      username,
      name,
      email: null,
      role: 'EMPLOYEE',
      employee_id: generateOfficialEmployeeId(username),
      verified: false,
      status: 'ACTIVE',
    }, { onConflict: 'id' });

  if (profileError) {
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(authData.user.id);
    if (deleteError) console.error('[EMPLOYEE-SIGNUP] Could not roll back Auth user:', deleteError.message);
    if (profileError.code === '23505') return jsonError(409, 'That username is already used');
    console.error('[EMPLOYEE-SIGNUP] Profile creation failed:', profileError.message);
    return jsonError(500, 'Could not create employee account');
  }

  return jsonResponse(201, { success: true, username, pendingApproval: true });
}

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function jsonError(status: number, message: string): Response {
  return jsonResponse(status, { message });
}

if (import.meta.main) Deno.serve(handler);
