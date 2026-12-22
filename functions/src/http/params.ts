// A `:name` parameter is always a single string, but Express's type also allows a splat's array
import type { Request } from "express";
import type { AuthedRequest } from "./auth";

export type ParamsRequest = Request<Record<string, string>>;

// After verifyAuth
export type AuthedParamsRequest = AuthedRequest & ParamsRequest;

// `fallback` if missing, unparsable or 0, then clamped to [min, max]
export function intParam(raw: unknown, fallback: number, max: number, min = 1): number {
  return Math.min(Math.max(parseInt(raw as string) || fallback, min), max);
}
