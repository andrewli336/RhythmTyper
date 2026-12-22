// The real app and routes, with only the token check faked
// A bearer token is `<uid>`, `unverified:<uid>` or "bad"
// Each request gets its own IP so rate limits don't get in the way
import express, { type Express } from "express";
import type { Server } from "http";
import type { AddressInfo } from "net";
import admin from "firebase-admin";
import { smallBodies } from "../src/http/bodyParsers";
import { clearUserCache } from "../src/http/auth";

const BOT_SECRET = "test-bot-secret";

function stubTokenVerification() {
  jest.spyOn(admin, "auth").mockReturnValue({
    verifyIdToken: async (token: string) => {
      if (token === "bad") throw new Error("invalid token");
      if (token.startsWith("unverified:")) {
        return {
          uid: token.slice("unverified:".length),
          email_verified: false,
          firebase: { sign_in_provider: "password" },
        };
      }
      return { uid: token, email_verified: true, firebase: { sign_in_provider: "google.com" } };
    },
  } as unknown as ReturnType<typeof admin.auth>);
}

let ipCounter = 0;
const nextIp = () => {
  ipCounter++;
  return `10.${(ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
};

interface RequestOptions {
  token?: string;
  bot?: boolean | string;
  body?: unknown;
  raw?: string | Buffer | Uint8Array;
  contentType?: string;
}

// Every route answers with a JSON object, so a caller expecting another shape names it
interface TestResponse<T = Record<string, unknown>> {
  status: number;
  body: T;
  headers: Headers;
}

export interface TestApp {
  request<T = Record<string, unknown>>(method: string, path: string, options?: RequestOptions): Promise<TestResponse<T>>;
  close(): Promise<Error | undefined>;
}

// request(method, path, { token, bot, body, raw, contentType }) resolves to { status, body }
// The body is parsed as JSON if it's JSON
async function startApp(...registers: ((app: Express) => void)[]): Promise<TestApp> {
  process.env.DISCORD_BOT_SECRET = BOT_SECRET;
  stubTokenVerification();
  const app = express();
  app.set("trust proxy", true);
  app.use(smallBodies());
  for (const register of registers) register(app);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  async function request<T>(
    method: string, path: string, { token, bot, body, raw, contentType }: RequestOptions = {},
  ): Promise<TestResponse<T>> {
    // The user-row cache sticks around after each test's TRUNCATE
    clearUserCache();
    const headers: Record<string, string> = { "X-Forwarded-For": nextIp() };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (bot) headers["x-bot-secret"] = bot === true ? BOT_SECRET : bot;
    let payload: string | Buffer | Uint8Array | undefined;
    if (raw !== undefined) {
      payload = raw;
      headers["Content-Type"] = contentType || "application/octet-stream";
    } else if (body !== undefined) {
      payload = JSON.stringify(body);
      headers["Content-Type"] = "application/json";
    }
    const res = await fetch(base + path, { method: method.toUpperCase(), headers, body: payload });
    const text = await res.text();
    let parsed: unknown = text;
    try { parsed = JSON.parse(text); } catch { /* Not JSON */ }
    return { status: res.status, body: parsed as T, headers: res.headers };
  }

  const close = () => new Promise<Error | undefined>((resolve) => server.close(resolve));
  return { request, close };
}

export { startApp };
