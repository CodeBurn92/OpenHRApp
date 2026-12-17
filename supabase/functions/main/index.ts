import { handler as registerHandler } from '../register/index.ts';

Deno.serve(async (req: Request) => {
  const path = new URL(req.url).pathname;
  if (path === '/functions/v1/register' || path === '/register') {
    return registerHandler(req);
  }

  return new Response(
    JSON.stringify({ status: "ok", service: "openhr-edge-runtime" }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }
  );
});
