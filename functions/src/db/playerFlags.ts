// player flag storage and admin queries

import { pool, type Queryable } from "./pool";
import { MAX_FLAG_KEYS, type CheatFlag } from "../../../shared/inputFlags";
import type { PoolClient } from "pg";

type FlagStatus = "pending" | "cleared" | "confirmed";
type ReviewStatus = Exclude<FlagStatus, "pending">;

function isFlagStatus(value: unknown): value is FlagStatus {
  return value === "pending" || value === "cleared" || value === "confirmed";
}

function isReviewStatus(value: unknown): value is ReviewStatus {
  return value === "cleared" || value === "confirmed";
}

interface FlagInsert {
  userId: string;
  scoreId: string | null;
  source: string;
  mapsetId: string;
  difficultyName: string;
  flags: CheatFlag[];
}

interface FlaggedPlayerRow {
  user_id: string;
  username: string;
  flag_count: number;
  newest: Date;
}

interface FlagRow {
  id: string | number;
  user_id: string;
  kind: string;
  details: unknown;
  mapset_id: string;
  difficulty_name: string;
  score_id: string | null;
  created_at: Date;
}

interface FlaggedPlayer {
  userId: string;
  username: string;
  flagCount: number;
  flags: {
    id: number;
    kind: string;
    details: unknown;
    mapsetId: string;
    difficultyName: string;
    scoreId: string | null;
    createdAt: Date;
  }[];
}

interface ListFlaggedPlayersOptions {
  status?: FlagStatus;
  limit?: number;
}

async function insertFlagRows(c: PoolClient, insert: FlagInsert): Promise<void> {
  for (const flag of insert.flags) {
    await c.query(
      `INSERT INTO player_flags
         (user_id, score_id, source, mapset_id, difficulty_name, kind, details)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (user_id, source, kind) DO NOTHING`,
      [
        insert.userId, insert.scoreId, insert.source, insert.mapsetId, insert.difficultyName, flag.kind,
        JSON.stringify({
          count: flag.count,
          firstInputIndex: flag.firstInputIndex,
          keys: flag.keys.slice(0, MAX_FLAG_KEYS),
        }),
      ]);
  }
}

async function insertScoreFlags(c: PoolClient, {
  userId, scoreId, mapsetId, difficultyName, flags,
}: {
  userId: string;
  scoreId: string;
  mapsetId: string;
  difficultyName: string;
  flags: CheatFlag[];
}): Promise<void> {
  await insertFlagRows(c, {
    userId, scoreId, source: `score:${scoreId}`, mapsetId, difficultyName, flags,
  });
}

async function insertAttemptFlags(c: PoolClient, {
  userId, attemptId, mapsetId, difficultyName, flags,
}: {
  userId: string;
  attemptId: string;
  mapsetId: string;
  difficultyName: string;
  flags: CheatFlag[];
}): Promise<void> {
  await insertFlagRows(c, {
    userId, scoreId: null, source: `attempt:${attemptId}`, mapsetId, difficultyName, flags,
  });
}

async function listFlaggedPlayers({
  status = "pending", limit = 50,
}: ListFlaggedPlayersOptions = {}, client: Queryable = pool): Promise<FlaggedPlayer[]> {
  const boundedLimit = Number.isFinite(limit) ? Math.min(Math.max(Math.floor(limit), 1), 100) : 50;
  const { rows: players } = await client.query<FlaggedPlayerRow>(
    `SELECT pf.user_id, u.username, count(*)::int AS flag_count, max(pf.created_at) AS newest
       FROM player_flags pf
       JOIN users u ON u.id = pf.user_id
      WHERE pf.status = $1
      GROUP BY pf.user_id, u.username
      ORDER BY newest DESC, pf.user_id ASC
      LIMIT $2`, [status, boundedLimit]);
  if (!players.length) return [];

  const ids = players.map((player) => player.user_id);
  const { rows: flags } = await client.query<FlagRow>(
    `SELECT id, user_id, kind, details, mapset_id, difficulty_name, score_id, created_at
       FROM (
         SELECT pf.*, row_number() OVER (
                  PARTITION BY pf.user_id ORDER BY pf.created_at DESC, pf.id DESC
                ) AS rn
           FROM player_flags pf
          WHERE pf.status = $1 AND pf.user_id = ANY($2::text[])
       ) ranked
      WHERE rn <= 50
      ORDER BY created_at DESC, id DESC`, [status, ids]);

  const byUser = new Map<string, FlaggedPlayer["flags"]>();
  for (const row of flags) {
    const list = byUser.get(row.user_id) ?? [];
    list.push({
      id: Number(row.id),
      kind: row.kind,
      details: row.details,
      mapsetId: row.mapset_id,
      difficultyName: row.difficulty_name,
      scoreId: row.score_id,
      createdAt: row.created_at,
    });
    byUser.set(row.user_id, list);
  }

  return players.map((player) => ({
    userId: player.user_id,
    username: player.username,
    flagCount: player.flag_count,
    flags: byUser.get(player.user_id) ?? [],
  }));
}

async function reviewPlayerFlags({
  status, flagId, userId,
}: { status: ReviewStatus; flagId?: number; userId?: string },
reviewerId: string, client: Queryable = pool): Promise<number> {
  if ((flagId === undefined) === (userId === undefined)) return 0;
  const result = flagId !== undefined
    ? await client.query(
      `UPDATE player_flags
          SET status = $2, reviewed_at = now(), reviewed_by = $3
        WHERE id = $1 AND status = 'pending'`, [flagId, status, reviewerId])
    : await client.query(
      `UPDATE player_flags
          SET status = $2, reviewed_at = now(), reviewed_by = $3
        WHERE user_id = $1 AND status = 'pending'`, [userId, status, reviewerId]);
  return result.rowCount ?? 0;
}

export {
  isFlagStatus, isReviewStatus,
  insertScoreFlags, insertAttemptFlags, listFlaggedPlayers, reviewPlayerFlags,
};
