import type { Request, Response } from "express";
import { AppError, isPostgresError } from "./appError";

// An AppError is answered with its own status and body
// Anything else is logged and answered `{ error: msg }` with `status`
// `Req` is the request type that earlier middleware guarantees
function route<Req extends Request = Request>(
  msg: string | null, fn: (req: Req, res: Response) => unknown, { status = 500 }: { status?: number } = {},
): (req: Request, res: Response) => Promise<void> {
  return async (req, res) => {
    try {
      await fn(req as Req, res);
    } catch (error) {
      if (error instanceof AppError) {
        res.status(error.status).json(error.responseBody());
        return;
      }
      console.error(error);
      res.status(status).json({ error: msg === null && !isPostgresError(error) ? (error as Error).message : (msg || "Request failed") });
    }
  };
}

export { route };
