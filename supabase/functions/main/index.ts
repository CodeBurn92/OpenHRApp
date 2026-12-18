import { handler as registerHandler } from '../register/index.ts';
import { handler as createEmployeeHandler } from '../create-employee/index.ts';
import { handler as adminResetPasswordHandler } from '../admin-reset-password/index.ts';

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

  return new Response(
    JSON.stringify({ status: "ok", service: "openhr-edge-runtime" }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }
  );
});
