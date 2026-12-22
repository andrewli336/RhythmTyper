// A refusal that route() answers with exactly its status and body
// Anything else thrown is a 500
// Clients check `code`, never the message
// Third-party bots read these bodies too, so never change their shape
export interface ErrorBody {
  error?: string;
  code?: string;
  [key: string]: unknown;
}

class AppError extends Error {
  code: string | undefined;
  status: number;
  body: ErrorBody | undefined;

  constructor(code: string | undefined, status: number, message: string, body: ErrorBody | undefined = undefined) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    this.body = body;
  }

  // JSON leaves out a code that's undefined
  responseBody(): ErrorBody {
    return this.body ?? { error: this.message, code: this.code };
  }
}

function httpError(status: number, messageOrBody: string | ErrorBody): AppError {
  if (typeof messageOrBody === "string") {
    return new AppError(undefined, status, messageOrBody, { error: messageOrBody });
  }
  const body = messageOrBody;
  return new AppError(body.code, status, body.error ?? "", body);
}

// The codes clients read, so add one here before you throw it
const ErrorCode = Object.freeze({
  // The map's status changed mid-submit, so the client refreshes its cached statuses
  MAP_STATUS_CHANGED: "MAP_STATUS_CHANGED",
} as const);

// A Postgres error's text names types and constraints, so a 500 never shows it to clients
function isPostgresError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[0-9A-Z]{5}$/.test(code);
}

export { AppError, ErrorCode, httpError, isPostgresError };
