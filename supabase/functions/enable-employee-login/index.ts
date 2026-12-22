// OpenHRApp — Enable username/password login for an existing employee profile.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isValidUsername, normalizeUsername, usernameAuthEmail } from '../_shared/username.ts';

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
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonError(500, 'Employee login service is not configured');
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
      return jsonError(403, 'Only organization Admin/HR can enable employee login access');
    }

    const body = await req.json().catch(() => null);
    const profileId = typeof body?.profileId === 'string' ? body.profileId.trim() : '';
    const username = typeof body?.username === 'string' ? normalizeUsername(body.username) : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!uuidPattern.test(profileId)) return jsonError(400, 'A valid employee profile is required');
    if (!isValidUsername(username)) {
      return jsonError(400, 'Username must be 3-30 characters using letters, numbers, dots, underscores, or hyphens');
    }
    if (password.length < 8) return jsonError(400, 'Initial password must be at least 8 characters');

    const { data: target, error: targetError } = await adminClient
      .from('profiles')
      .select('id, auth_user_id, organization_id, role, status, avatar, name')
      .eq('id', profileId)
      .maybeSingle();
    if (targetError) {
      console.error('[ENABLE-EMPLOYEE-LOGIN] Profile lookup failed:', targetError.message);
      return jsonError(500, 'Could not load employee profile');
    }
    if (!target) return jsonError(404, 'Employee profile not found');
    if (target.organization_id !== callerProfile.organization_id) {
      return jsonError(403, 'You can only enable login for employees in your organization');
    }
    if (target.auth_user_id) return jsonError(409, 'This employee already has login access');
    if (target.role !== 'EMPLOYEE' || target.status !== 'ACTIVE') {
      return jsonError(409, 'Only active employee profiles can be given login access');
    }

    const { data: duplicate, error: duplicateError } = await adminClient
      .from('profiles')
      .select('id')
      .eq('username', username)
      .maybeSingle();
    if (duplicateError) {
      console.error('[ENABLE-EMPLOYEE-LOGIN] Username lookup failed:', duplicateError.message);
      return jsonError(500, 'Could not verify username availability');
    }
    if (duplicate) return jsonError(409, 'That username is already used');

    const { error: expiredTokensError } = await adminClient
      .from('profile_login_link_tokens')
      .delete()
      .lt('expires_at', new Date().toISOString());
    if (expiredTokensError) {
      console.error('[ENABLE-EMPLOYEE-LOGIN] Expired token cleanup failed:', expiredTokensError.message);
      return jsonError(500, 'Could not prepare employee login access');
    }

    const token = crypto.randomUUID();
    const { error: tokenError } = await adminClient
      .from('profile_login_link_tokens')
      .insert({ token, profile_id: profileId, username });
    if (tokenError) {
      console.error('[ENABLE-EMPLOYEE-LOGIN] Link token creation failed:', tokenError.message);
      return jsonError(500, 'Could not prepare employee login access');
    }

    const syntheticEmail = await usernameAuthEmail(username);
    const { data: authData, error: createError } = await adminClient.auth.admin.createUser({
      email: syntheticEmail,
      password,
      email_confirm: true,
      user_metadata: {
        name: target.name,
        openhr_login_link_token: token,
      },
    });

    if (createError || !authData.user) {
      await deleteLinkToken(adminClient, token);
      console.error('[ENABLE-EMPLOYEE-LOGIN] Auth account creation failed:', createError?.message || 'No user returned');
      return jsonError(409, 'Could not create login account. Check that the username is available and try again.');
    }

    const { data: linkedProfile, error: linkedProfileError } = await adminClient
      .from('profiles')
      .select('id, avatar')
      .eq('auth_user_id', authData.user.id)
      .maybeSingle();
    if (!linkedProfile && !linkedProfileError) {
      const { data: repairedProfile, error: repairError } = await adminClient
        .from('profiles')
        .update({
          id: authData.user.id,
          auth_user_id: authData.user.id,
          username,
        })
        .eq('id', profileId)
        .eq('auth_user_id', null)
        .select('id, avatar')
        .maybeSingle();
      if (repairError) console.error('[ENABLE-EMPLOYEE-LOGIN] Profile login fallback failed:', repairError.message);
      if (!repairedProfile) console.error('[ENABLE-EMPLOYEE-LOGIN] Profile login fallback did not link profile');
    }
    const { data: verifiedProfile, error: verifiedProfileError } = await adminClient
      .from('profiles')
      .select('id, username, avatar')
      .eq('auth_user_id', authData.user.id)
      .maybeSingle();
    if (linkedProfileError || verifiedProfileError || !verifiedProfile || verifiedProfile.id !== authData.user.id) {
      console.error('[ENABLE-EMPLOYEE-LOGIN] Auth account was not linked to its profile:', linkedProfileError?.message || 'No linked profile returned');
      const { error: deleteUserError } = await adminClient.auth.admin.deleteUser(authData.user.id);
      if (deleteUserError) console.error('[ENABLE-EMPLOYEE-LOGIN] Orphan account cleanup failed:', deleteUserError.message);
      await deleteLinkToken(adminClient, token);
      return jsonError(500, 'Login account could not be linked to the employee profile');
    }
    if (verifiedProfile.username !== username) {
      const { error: usernameRepairError } = await adminClient
        .from('profiles')
        .update({ username })
        .eq('id', authData.user.id);
      if (usernameRepairError) {
        console.error('[ENABLE-EMPLOYEE-LOGIN] Username fallback failed:', usernameRepairError.message);
        await adminClient.auth.admin.deleteUser(authData.user.id);
        await deleteLinkToken(adminClient, token);
        return jsonError(500, 'Could not assign the employee username');
      }
    }

    let warning: string | undefined;
    const oldAvatarPath = typeof target.avatar === 'string' ? target.avatar : '';
    if (oldAvatarPath.startsWith(`${profileId}/`)) {
      const newAvatarPath = `${authData.user.id}/${oldAvatarPath.slice(profileId.length + 1)}`;
      const { error: copyError } = await adminClient.storage.from('avatars').copy(oldAvatarPath, newAvatarPath);
      if (copyError) {
        warning = 'The login was enabled, but the profile image could not be moved. Re-upload it if it no longer appears.';
        console.error('[ENABLE-EMPLOYEE-LOGIN] Avatar copy failed:', copyError.message);
      } else {
        const { error: avatarUpdateError } = await adminClient
          .from('profiles')
          .update({ avatar: newAvatarPath })
          .eq('id', authData.user.id);
        if (avatarUpdateError) {
          warning = 'The login was enabled, but the profile image could not be moved. Re-upload it if it no longer appears.';
          console.error('[ENABLE-EMPLOYEE-LOGIN] Avatar path update failed:', avatarUpdateError.message);
          const { error: cleanupError } = await adminClient.storage.from('avatars').remove([newAvatarPath]);
          if (cleanupError) console.error('[ENABLE-EMPLOYEE-LOGIN] Avatar copy cleanup failed:', cleanupError.message);
        }
      }
    }

    return new Response(
      JSON.stringify({ success: true, profileId: authData.user.id, username, warning }),
      { status: 201, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (error) {
    console.error('[ENABLE-EMPLOYEE-LOGIN] Unexpected error:', error);
    return jsonError(500, 'Could not enable employee login access');
  }
}

async function deleteLinkToken(adminClient: ReturnType<typeof createClient>, token: string): Promise<void> {
  const { error } = await adminClient.from('profile_login_link_tokens').delete().eq('token', token);
  if (error) console.error('[ENABLE-EMPLOYEE-LOGIN] Link token cleanup failed:', error.message);
}

function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ message }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

if (import.meta.main) Deno.serve(handler);
