// OpenHRApp — Admin Reset Employee Password
// Requires ADMIN / HR / SUPER_ADMIN caller and same-organization target.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonError(405, 'Method not allowed');
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonError(401, 'Missing Authorization header');

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const anonClient = createClient(
      supabaseUrl,
      anonKey,
      { global: { headers: { Authorization: authHeader } } },
    );

    const { data: { user: caller }, error: authErr } = await anonClient.auth.getUser();
    if (authErr || !caller) return jsonError(401, 'Invalid token');

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: callerProfile, error: profileErr } = await adminClient
      .from('profiles')
      .select('role, organization_id')
      .eq('id', caller.id)
      .single();

    if (profileErr || !callerProfile) return jsonError(403, 'Caller profile not found');
    if (!['ADMIN', 'HR', 'SUPER_ADMIN'].includes(callerProfile.role)) {
      return jsonError(403, 'Only ADMIN or HR can reset employee passwords');
    }

    const body = await req.json().catch(() => ({}));
    const userId = body?.userId?.toString()?.trim() ?? '';
    const password = body?.password?.toString() ?? '';
    if (!userId) return jsonError(400, 'Missing required field: userId');
    if (password.length < 8) return jsonError(400, 'Password must be at least 8 characters');

    const { data: targetProfile, error: targetErr } = await adminClient
      .from('profiles')
      .select('organization_id, auth_user_id')
      .eq('id', userId)
      .single();

    if (targetErr || !targetProfile) return jsonError(404, 'Employee not found');
    if (callerProfile.role !== 'SUPER_ADMIN' &&
        targetProfile.organization_id !== callerProfile.organization_id) {
      return jsonError(403, 'Cannot reset a password for an employee from another organization');
    }
    if (!targetProfile.auth_user_id) return jsonError(409, 'This employee profile has no login account');

    const resetRes = await fetch(
      `${supabaseUrl}/auth/v1/admin/users/${targetProfile.auth_user_id}`,
      {
        method: 'PUT',
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password }),
      },
    );

    if (!resetRes.ok) {
      const errBody = await resetRes.text().catch(() => '');
      return jsonError(400, `Failed to reset password: ${resetRes.status} ${errBody}`);
    }

    return new Response(
      JSON.stringify({ success: true, userId }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[ADMIN-RESET-PASSWORD]', msg);
    return jsonError(500, msg);
  }
}

function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ message }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

if (import.meta.main) {
  Deno.serve(handler);
}
