// Every try at a map, finished or not
// Each adds its duration to the player's playtime, so the total matches recomputePlaytime
// Each also adds 1 to the player's, map's and difficulty's play counts
import type { PoolClient } from "pg";
import { getSpeedMultiplier, MOD_SETTING_RANGES } from "../../../shared/scoring/odCalculations";
import { parseInputFlags } from "../score/inputFlags";
import { insertAttemptFlags } from "./playerFlags";
import type { CheatFlag } from "../../../shared/inputFlags";

// Only the submit path writes 'completed', and 'legacy' is a playtime adjustment row
type ClientOutcome = "retry" | "quit" | "failed";
const CLIENT_OUTCOMES: ReadonlySet<unknown> = new Set<ClientOutcome>(["retry", "quit", "failed"]);
const MAX_BATCH = 100;
// The most unfinished-attempt time a player can add in any 24 hours
const DAILY_CAP_MS = 24 * 60 * 60 * 1000;

function playRateOf(mods: unknown, modSettings: { rate?: number } | null | undefined): number {
  return modSettings?.rate ?? getSpeedMultiplier(mods);
}

interface CompletedAttempt {
  userId: string;
  mapsetId: string;
  difficultyName: string;
  lengthSeconds: number | null;
  rate: number;
  scoreId: string;
}

async function insertCompletedAttempt(c: PoolClient, { userId, mapsetId, difficultyName, lengthSeconds, rate, scoreId }: CompletedAttempt): Promise<number> {
  const { rows: [r] } = await c.query<{ duration_ms: string | number }>(
    `INSERT INTO attempts (user_id, mapset_id, difficulty_name, progress_ms, rate, outcome, score_id)
     VALUES ($1,$2,$3,$4,$5,'completed',$6)
     RETURNING duration_ms`,
    [userId, mapsetId, difficultyName, Math.round((lengthSeconds || 0) * 1000), rate, scoreId]);
  return Number(r.duration_ms);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ReportedAttempt {
  id: string;
  mapsetId: string;
  difficultyName: string;
  progressMs: number;
  rate: number;
  outcome: ClientOutcome;
  inputFlags: CheatFlag[];
}

// Untrusted input, so anything off is dropped (null) rather than fixed up
function parseReportedAttempt(raw: unknown): ReportedAttempt | null {
  if (!raw || typeof raw !== "object") return null;
  const { id, mapsetId, difficultyName, progressMs, rate, outcome, inputFlags } = raw as Record<string, unknown>;
  const { min, max } = MOD_SETTING_RANGES.rate;
  if (typeof id !== "string" || !UUID_RE.test(id)) return null;
  if (typeof mapsetId !== "string" || !mapsetId || mapsetId.length > 100) return null;
  if (typeof difficultyName !== "string" || !difficultyName || difficultyName.length > 200) return null;
  if (typeof progressMs !== "number" || !Number.isFinite(progressMs) || progressMs <= 0) return null;
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate < min || rate > max) return null;
  if (!CLIENT_OUTCOMES.has(outcome)) return null;
  return {
    id: id.toLowerCase(), mapsetId, difficultyName, progressMs: Math.round(progressMs), rate,
    outcome: outcome as ClientOutcome, inputFlags: parseInputFlags(inputFlags),
  };
}

// Only uploaded difficulties count, progress is clamped to the length, re-sent ids are ignored,
// and attempts past the daily cap are dropped
async function recordAttempts(c: PoolClient, userId: string, rawAttempts: unknown): Promise<number> {
  const parsed = (Array.isArray(rawAttempts) ? rawAttempts.slice(0, MAX_BATCH) : [])
    .map(parseReportedAttempt).filter((a): a is ReportedAttempt => Boolean(a));
  if (!parsed.length) return 0;

  // The same first lock a submit takes, so two transactions never write the running total at once
  await c.query(
    "INSERT INTO player_stats (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING", [userId]);
  await c.query("SELECT user_id FROM player_stats WHERE user_id = $1 FOR UPDATE", [userId]);

  const { rows: lengths } = await c.query<{ id: string; mapset_id: string; name: string; length_seconds: number | null }>(
    `SELECT d.id, d.mapset_id, d.name, d.length_seconds
     FROM difficulties d JOIN maps m ON m.mapset_id = d.mapset_id AND m.deleted_at IS NULL
     WHERE (d.mapset_id, d.name) IN (SELECT * FROM unnest($1::text[], $2::text[]))`,
    [parsed.map((a) => a.mapsetId), parsed.map((a) => a.difficultyName)]);
  const difficultyOf = new Map(lengths.map((r) =>
    [`${r.mapset_id}\0${r.name}`, { id: r.id, lengthMs: Math.round((r.length_seconds || 0) * 1000) }]));

  // store flags even if this attempt is resent or over the playtime cap
  for (const a of parsed) {
    const d = difficultyOf.get(`${a.mapsetId}\0${a.difficultyName}`);
    if (!d || !a.inputFlags.length) continue;
    await insertAttemptFlags(c, {
      userId, attemptId: a.id, mapsetId: a.mapsetId, difficultyName: a.difficultyName, flags: a.inputFlags,
    });
  }

  const { rows: [recent] } = await c.query<{ ms: string }>(
    `SELECT COALESCE(sum(duration_ms), 0)::bigint AS ms FROM attempts
     WHERE user_id = $1 AND played_at > now() - interval '24 hours' AND outcome <> 'legacy'`,
    [userId]);
  let budget = DAILY_CAP_MS - Number(recent.ms);

  let added = 0;
  let addedMs = 0;
  const perMapset = new Map<string, number>();
  const perDifficulty = new Map<string, number>();
  for (const a of parsed) {
    const d = difficultyOf.get(`${a.mapsetId}\0${a.difficultyName}`);
    if (!d?.lengthMs) continue;
    const progressMs = Math.min(a.progressMs, d.lengthMs);
    if (Math.round(progressMs / a.rate) > budget) break;
    const { rows } = await c.query<{ duration_ms: string | number }>(
      `INSERT INTO attempts (user_id, mapset_id, difficulty_name, progress_ms, rate, outcome, client_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (client_id) DO NOTHING
       RETURNING duration_ms`,
      [userId, a.mapsetId, a.difficultyName, progressMs, a.rate, a.outcome, a.id]);
    if (!rows.length) continue;
    const ms = Number(rows[0].duration_ms);
    budget -= ms;
    addedMs += ms;
    added++;
    perMapset.set(a.mapsetId, (perMapset.get(a.mapsetId) || 0) + 1);
    perDifficulty.set(d.id, (perDifficulty.get(d.id) || 0) + 1);
  }
  if (!added) return 0;

  // Locks the player, then maps, then difficulties, each in id order
  // A submit locks in the same order, so the two can't deadlock
  await c.query(
    `UPDATE player_stats SET playtime_ms = playtime_ms + $2, play_count = play_count + $3
     WHERE user_id = $1`,
    [userId, addedMs, added]);
  for (const [mapsetId, n] of [...perMapset].sort(([x], [y]) => (x < y ? -1 : 1))) {
    await c.query(
      "UPDATE maps SET play_count = play_count + $2, last_played = now() WHERE mapset_id = $1",
      [mapsetId, n]);
  }
  for (const [diffId, n] of [...perDifficulty].sort(([x], [y]) => (x < y ? -1 : 1))) {
    await c.query("UPDATE difficulties SET play_count = play_count + $2 WHERE id = $1", [diffId, n]);
  }
  return added;
}

export { playRateOf, insertCompletedAttempt, recordAttempts };
