// The app-wide parser runs before auth, so its small limit caps what a stranger can make us hold
// largeJsonBody runs after a route's auth and rate limit

import express, { type RequestHandler } from "express";

const SMALL_BODY_LIMIT = 1024 * 1024;

// Normalized the way Express matches routes: case-insensitive, trailing slash optional
const normalize = (path: string): string => path.toLowerCase().replace(/\/+$/, "");
const ownParserPaths = new Set<string>();

function smallBodies(): RequestHandler {
  const json = express.json({ limit: SMALL_BODY_LIMIT });
  const form = express.urlencoded({ limit: SMALL_BODY_LIMIT, extended: true });
  return (req, res, next) => {
    if (ownParserPaths.has(normalize(req.path))) return next();
    json(req, res, (err?: unknown) => (err ? next(err) : form(req, res, next)));
  };
}

// `path` exactly as registered, and `limit` in bytes
function largeJsonBody(path: string, limit: number): RequestHandler {
  ownParserPaths.add(normalize(path));
  return express.json({ limit });
}

export { smallBodies, largeJsonBody };
