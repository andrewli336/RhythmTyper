// The queries behind the admin endpoints
import { pool, type Queryable } from "../db/pool";
import { judgmentColumns, type JudgmentRow } from "../db/judgments";
import { ALL_RANKS_SYNC } from "../db/playerTotals";

interface ScoreForDeleteRow extends JudgmentRow {
  id: string;
  short_id: string | null;
  user_id: string;
  mapset_id: string;
  difficulty_name: string;
  pp: number | null;
  score: number;
}

interface TopPPScoreRow extends JudgmentRow {
  pp: number;
  accuracy: number;
  score: number;
  max_combo: number;
  grade: string | null;
  mods: string[];
  played_at: Date;
  difficulty_name: string;
  username: string;
  song_name: string | null;
  artist_name: string | null;
}

interface PPRecordRow extends JudgmentRow {
  pp: number;
  played_at: Date;
  accuracy: number;
  grade: string | null;
  mods: string[];
  difficulty_name: string;
  username: string;
  song_name: string | null;
}

async function adminFlag(uid: string, client: Queryable = pool): Promise<{ is_admin: boolean } | null> {
  const { rows } = await client.query<{ is_admin: boolean }>(
    `SELECT is_admin FROM users WHERE id = $1 AND deleted_at IS NULL`,
    [uid]);
  return rows[0] || null;
}

async function scoreForDelete(scoreId: string, client: Queryable = pool): Promise<ScoreForDeleteRow | null> {
  const { rows } = await client.query<ScoreForDeleteRow>(
    `SELECT id, short_id, user_id, mapset_id, difficulty_name,
              pp::float8 AS pp, score::float8 AS score, ${judgmentColumns()}
       FROM scores WHERE id = $1`, [scoreId]);
  return rows[0] || null;
}

// A pinned score has a foreign key pointing at the score
async function deletePinsOfScore(scoreId: string, client: Queryable = pool): Promise<void> {
  await client.query(`DELETE FROM pinned_scores WHERE score_id = $1`, [scoreId]);
}

async function deleteScoreRow(scoreId: string, client: Queryable = pool): Promise<void> {
  await client.query(`DELETE FROM scores WHERE id = $1`, [scoreId]);
}

async function syncAllRanks(client: Queryable = pool): Promise<void> {
  await client.query(ALL_RANKS_SYNC);
}

async function onlineStats(days: number, client: Queryable = pool): Promise<{ at: Date; online_count: number }[]> {
  const { rows } = await client.query<{ at: Date; online_count: number }>(
    `SELECT at, online_count FROM online_stats
       WHERE at > now() - make_interval(days => $1) ORDER BY at ASC`, [days]);
  return rows;
}

async function topPPScores(client: Queryable = pool): Promise<TopPPScoreRow[]> {
  const { rows } = await client.query<TopPPScoreRow>(
    `SELECT s.pp::float8 AS pp, s.accuracy::float8 AS accuracy,
              s.score::float8 AS score, s.max_combo, s.grade, s.mods, s.played_at,
              s.difficulty_name, ${judgmentColumns("s.")},
              u.username, m.song_name, m.artist_name
       FROM scores s
       JOIN users u ON u.id = s.user_id AND u.banned = false AND u.deleted_at IS NULL
       LEFT JOIN maps m ON m.mapset_id = s.mapset_id
       WHERE s.is_ranked AND s.pp > 0
       ORDER BY s.pp DESC LIMIT 100`);
  return rows;
}

// Scores that beat every earlier pp score
// Unranked plays are filtered out first, since one carrying pp could hide every record after it
async function ppHistory(client: Queryable = pool): Promise<PPRecordRow[]> {
  const { rows } = await client.query<PPRecordRow>(
    `SELECT t.pp::float8 AS pp, t.played_at, t.accuracy::float8 AS accuracy,
              t.grade, t.mods, t.difficulty_name, ${judgmentColumns("t.")},
              u.username, m.song_name
       FROM (
         SELECT s.*, max(s.pp) OVER (ORDER BY s.played_at
                  ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS prev_max
         FROM scores s
         JOIN users su ON su.id = s.user_id
         WHERE s.is_ranked AND s.pp > 0
           AND su.banned = false AND su.deleted_at IS NULL
       ) t
       JOIN users u ON u.id = t.user_id
       LEFT JOIN maps m ON m.mapset_id = t.mapset_id
       WHERE t.pp > COALESCE(t.prev_max, 0)
       ORDER BY t.played_at ASC`);
  return rows;
}

// Each role write below returns the { username } row, or null if no live user has that id
async function linkDiscordId(userId: string, discordId: string | null, client: Queryable = pool): Promise<{ username: string } | null> {
  const { rows } = await client.query<{ username: string }>(
    `UPDATE users SET discord_id = $2 WHERE id = $1 AND deleted_at IS NULL
       RETURNING username`, [userId, discordId]);
  return rows[0] || null;
}

// Also links the Discord id, because the bot can only reach a rank manager through it
async function grantRankManager(userId: string, discordId: string, client: Queryable = pool): Promise<{ username: string } | null> {
  const { rows } = await client.query<{ username: string }>(
    `UPDATE users SET is_rank_manager = true, is_nominator = true, discord_id = $2
       WHERE id = $1 AND deleted_at IS NULL
       RETURNING username`, [userId, discordId]);
  return rows[0] || null;
}

// Revoking deliberately leaves is_nominator alone, since /revokeRankPerms clears that
async function revokeRankManager(userId: string, client: Queryable = pool): Promise<{ username: string } | null> {
  const { rows } = await client.query<{ username: string }>(
    `UPDATE users SET is_rank_manager = false WHERE id = $1 AND deleted_at IS NULL
       RETURNING username`, [userId]);
  return rows[0] || null;
}

export {
  adminFlag, scoreForDelete, deletePinsOfScore, deleteScoreRow, syncAllRanks, onlineStats,
  topPPScores, ppHistory, linkDiscordId, grantRankManager, revokeRankManager,
};
