// OpenHRApp — Delete Employee Edge Function
// Requires ADMIN / HR / SUPER_ADMIN caller. Deletes the Auth identity when one
// exists, or deletes the profile directly when it is a directory-only record.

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
    // Verify caller JWT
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

    // Fetch caller's profile to verify role + org
    const { data: callerProfile, error: profileErr } = await adminClient
      .from('profiles')
      .select('role, organization_id')
      .eq('id', caller.id)
      .single();

    if (profileErr || !callerProfile) return jsonError(403, 'Caller profile not found');
    if (!['ADMIN', 'SUPER_ADMIN'].includes(callerProfile.role)) {
      return jsonError(403, 'Only organization Admin or Super Admin can delete employees');
    }

    const body = await req.json().catch(() => ({}));
    const userId = body?.userId?.toString()?.trim() ?? '';
    if (!userId) return jsonError(400, 'Missing required field: userId');

    // Resolve target profile and enforce same-org (super admins bypass).
    const { data: targetProfile, error: targetErr } = await adminClient
      .from('profiles')
      .select('id, organization_id, role, auth_user_id, avatar')
      .eq('id', userId)
      .single();

    if (targetErr || !targetProfile) return jsonError(404, 'Employee not found');
    if (userId === caller.id || targetProfile.auth_user_id === caller.id) {
      return jsonError(400, 'You cannot delete your own account');
    }

    if (callerProfile.role !== 'SUPER_ADMIN' &&
        targetProfile.organization_id !== callerProfile.organization_id) {
      return jsonError(403, 'Cannot delete an employee from another organization');
    }

    // Prevent deleting the last admin in an organization
    if (targetProfile.role === 'ADMIN' && targetProfile.organization_id) {
      const { count, error: countErr } = await adminClient
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', targetProfile.organization_id)
        .eq('role', 'ADMIN');

      if (!countErr && count !== null && count <= 1) {
        return jsonError(400, 'Cannot delete the last admin of an organization. Promote another user to ADMIN first.');
      }
    }

    if (targetProfile.auth_user_id) {
      const { error: deleteErr } = await adminClient.auth.admin.deleteUser(targetProfile.auth_user_id);
      if (deleteErr) {
        console.error('[DELETE-EMPLOYEE] Failed to delete auth user:', deleteErr);
        return jsonError(400, 'Failed to delete user: ' + deleteErr.message);
      }
    } else {
      const { data: deletedProfile, error: deleteErr } = await adminClient
        .from('profiles')
        .delete()
        .eq('id', targetProfile.id)
        .eq('organization_id', targetProfile.organization_id)
        .select('id')
        .maybeSingle();
      if (deleteErr || !deletedProfile) {
        console.error('[DELETE-EMPLOYEE] Failed to delete directory-only profile:', deleteErr?.message || 'Profile not found');
        return jsonError(400, 'Failed to delete employee profile');
      }
    }

    if (targetProfile.avatar) {
      const { error: avatarError } = await adminClient.storage
        .from('avatars')
        .remove([targetProfile.avatar]);
      if (avatarError) console.warn('[DELETE-EMPLOYEE] Profile avatar cleanup failed:', avatarError.message);
    }

    return new Response(
      JSON.stringify({ success: true, userId }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[DELETE-EMPLOYEE]', msg);
    return jsonError(500, msg);
  }
}

function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ message }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

if (import.meta.main) Deno.serve(handler);
