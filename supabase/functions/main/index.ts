import { handler as registerHandler } from '../register/index.ts';
import { handler as createEmployeeHandler } from '../create-employee/index.ts';
import { handler as adminResetPasswordHandler } from '../admin-reset-password/index.ts';
import { handler as assignUsernameHandler } from '../assign-username/index.ts';
import { handler as enableEmployeeLoginHandler } from '../enable-employee-login/index.ts';
import { handler as adminVerifyEmployeeHandler } from '../admin-verify-employee/index.ts';
import { handler as autoCloseSessionsHandler } from '../cron-auto-close-sessions/index.ts';
import { handler as updateEmployeeProfileHandler } from '../update-employee-profile/index.ts';
import { handler as deleteEmployeeHandler } from '../delete-employee/index.ts';
import { handler as adminOffboardEmployeeHandler } from '../admin-offboard-employee/index.ts';

Deno.serve(async (req: Request) => {
  const path = new URL(req.url).pathname;
  if (path === '/functions/v1/register' || path === '/register') {
    return registerHandler(req);
  }
  if (path === '/functions/v1/create-employee' || path === '/create-employee') {
    return createEmployeeHandler(req);
  }
  if (path === '/functions/v1/admin-reset-password' || path === '/admin-reset-password') {
    return adminResetPasswordHandler(req);
  }
  if (
    path === '/functions/v1/create-employee-invite' || path === '/create-employee-invite'
    || path === '/functions/v1/accept-employee-invite' || path === '/accept-employee-invite'
    || path === '/functions/v1/employee-signup' || path === '/employee-signup'
  ) {
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Content-Type': 'application/json',
    };
    if (req.method === 'OPTIONS') return new Response('ok', { headers });
    return new Response(
      JSON.stringify({ message: 'Employee invitations and self-signup are no longer supported. Ask Admin or HR to create an employee profile.' }),
      { status: 410, headers },
    );
  }
  if (path === '/functions/v1/assign-username' || path === '/assign-username') {
    return assignUsernameHandler(req);
  }
  if (path === '/functions/v1/enable-employee-login' || path === '/enable-employee-login') {
    return enableEmployeeLoginHandler(req);
  }
  if (path === '/functions/v1/admin-verify-employee' || path === '/admin-verify-employee') {
    return adminVerifyEmployeeHandler(req);
  }
  if (path === '/functions/v1/cron-auto-close-sessions' || path === '/cron-auto-close-sessions') {
    return autoCloseSessionsHandler(req);
  }
  if (path === '/functions/v1/update-employee-profile' || path === '/update-employee-profile') {
    return updateEmployeeProfileHandler(req);
  }
  if (path === '/functions/v1/delete-employee' || path === '/delete-employee') {
    return deleteEmployeeHandler(req);
  }
  if (path === '/functions/v1/admin-offboard-employee' || path === '/admin-offboard-employee') {
    return adminOffboardEmployeeHandler(req);
  }

  return new Response(
    JSON.stringify({ status: "ok", service: "openhr-edge-runtime" }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }
  );
});
