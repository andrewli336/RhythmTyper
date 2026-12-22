// The API server, backed by Postgres (its environment is in functions/.env.template)
import "./src/requireConfig";
import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import cors from "cors";
import compression from "compression";
import { CDN_BASE_URL } from "./src/config";
import { pool } from "./src/db/pool";
import { smallBodies } from "./src/http/bodyParsers";
import { s3 } from "./src/storage/r2";
import { registerMapRoutes } from "./src/routes/maps";
import { registerLeaderboardRoutes } from "./src/routes/leaderboard";
import { registerProfileRoutes } from "./src/routes/profile";
import { registerMapInfoRoutes } from "./src/routes/mapInfo";
import { registerSocialRoutes } from "./src/routes/social";
import { registerProfileEditRoutes } from "./src/routes/profileEdits";
import { registerScoreRoutes } from "./src/routes/scores";
import { registerUploadRoutes } from "./src/routes/upload";
import { registerRankingRoutes } from "./src/routes/ranking";
import { registerModerationRoutes } from "./src/routes/moderation";
import { registerUserRoutes } from "./src/routes/users";
import { registerFormulaRoutes } from "./src/routes/formulas";
import { registerMultiplayerRoutes } from "./src/routes/multiplayer";
import { registerChatRoutes } from "./src/routes/chat";
import { registerAdminRoutes } from "./src/routes/admin";
import { registerAdminFormulaRoutes } from "./src/routes/adminFormulas";
import { registerStatsRoutes } from "./src/routes/stats";
import { registerMetaRoutes } from "./src/routes/meta";
import { registerDesktopRoutes } from "./src/routes/desktop";
import { startCrons } from "./src/cron";
import { failInterruptedJobs } from "./src/admin/jobs";

const app = express();
// Trust the address the reverse proxy on this machine adds, and nothing a client sends
// Rate limits go by req.ip
app.set("trust proxy", "loopback");
app.use(cors({ origin: true }));
// Gzip JSON responses, since replays are unzipped here to be reshaped and get big
app.use(compression());
// Small bodies parse before auth, and a route that takes a large one parses it after auth
app.use(smallBodies());

// In local development the storage folder is the CDN (CDN_BASE_URL points here)
if (s3?.serve) app.use("/files", s3.serve());

// Map files live on the CDN, not here, so redirect anyone who guesses them on this host
app.use((req, res, next) => {
  if (req.method === "GET" && req.path.startsWith("/beatmaps/")) {
    return res.redirect(301, `${CDN_BASE_URL}${req.url}`);
  }
  next();
});

const healthHandler: RequestHandler = async (req, res) => {
  const body: { ok: boolean; uptime: number; db?: { ok: boolean; latencyMs?: number } } =
    { ok: true, uptime: Math.round(process.uptime()) };
  try {
    const started = Date.now();
    await pool.query("SELECT 1");
    body.db = { ok: true, latencyMs: Date.now() - started };
    res.json(body);
  } catch (error) {
    console.error(error);
    body.ok = false;
    body.db = { ok: false };
    res.status(500).json(body);
  }
};
app.get("/healthz", healthHandler);
app.get("/health", healthHandler); // the client's offline check hits this path

registerMapRoutes(app);
registerLeaderboardRoutes(app);
registerProfileRoutes(app);
registerMapInfoRoutes(app);
registerSocialRoutes(app);
registerProfileEditRoutes(app);
registerScoreRoutes(app);
registerUploadRoutes(app);
registerRankingRoutes(app);
registerModerationRoutes(app);
registerUserRoutes(app);
registerFormulaRoutes(app);
registerMultiplayerRoutes(app);
registerChatRoutes(app);
registerAdminRoutes(app);
registerAdminFormulaRoutes(app);
registerStatsRoutes(app);
registerMetaRoutes(app);
registerDesktopRoutes(app);

startCrons();

// Anything a route didn't answer (like a malformed or oversized body) gets JSON,
// never Express's HTML page with a stack trace
const finalErrorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const status = error.status || error.statusCode || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ error: status >= 500 ? "Internal error" : "Bad request" });
};
app.use(finalErrorHandler);

const port = process.env.PORT || 3000;
// Only the proxy on this machine talks to the API
// Set HOST to listen on other addresses
const host = process.env.HOST || "127.0.0.1";
// This runs before we take requests, so it can't catch a job that started after boot
failInterruptedJobs()
  .catch((error: unknown) => console.error(error))
  // A PORT from the environment stays a string, which listen() still reads as a port
  .finally(() => app.listen(port as number, host, () => console.log(`rhythm-typer api listening on ${host}:${port}`)));
