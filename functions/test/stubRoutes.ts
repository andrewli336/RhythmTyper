// Route handlers without the HTTP stack or middleware, filed under "<method> <path>"
// httpHarness.ts runs the whole chain instead
import type { Express } from "express";

type Handler = (req: unknown, res: unknown) => unknown;

function collectRoutes(...registers: ((app: Express) => void)[]) {
  const routes: Record<string, Handler> = {};
  const app: Record<string, unknown> = {};
  for (const method of ["get", "post", "put", "delete"]) {
    app[method] = (path: string | string[], ...chain: unknown[]) => {
      routes[`${method} ${path}`] = chain[chain.length - 1] as Handler;
    };
  }
  for (const register of registers) register(app as unknown as Express);
  return routes;
}

// Takes any handler, since the request is whatever the test passes in
async function callRoute<T = Record<string, unknown>>(
  handler: (req: never, res: never) => unknown, req: Record<string, unknown>,
) {
  let status = 200;
  let body: T | undefined;
  const res = {
    set() { return res; },
    setHeader() { return res; },
    status(code: number) { status = code; return res; },
    json(b: T) { body = b; return res; },
    send(b: T) { body = b; return res; },
  };
  await (handler as Handler)(req, res);
  return { status, body: body as T };
}

export { collectRoutes, callRoute };
