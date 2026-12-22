// Data for profiles, the top bar and ranks
import { pool, type Queryable } from "../db/pool";
import { iso } from "../http/iso";
import { judgmentColumns, judgmentsOf, type JudgmentRow } from "../db/judgments";
import type { ModSettings } from "../score/scoreValidation";
import type { Activity } from "../db/activity";

interface PlayRow extends JudgmentRow {
  id: string;
  short_id: string | null;
  mapset_id: string;
  difficulty_name: string;
  pp: number | null;
  accuracy: number;
  score: string;
  max_combo: number;
  grade: string | null;
  mods: string[] | null;
  mod_settings: ModSettings | null;
  played_at: Date;
  song_name: string | null;
  artist_name: string | null;
}

interface PlayerStatsRow {
  user_id: string;
  total_pp: number;
  accuracy: number;
  play_count: number;
  total_score: string;
  ranked_score: string;
  playtime_ms: string;
  total_playtime: string;
  level: number;
  experience: string;
  global_rank: number | null;
  country_rank: number | null;
  grades_ss: number;
  grades_s: number;
  grades_a: number;
  grades_b: number;
  grades_c: number;
  grades_d: number;
  grades_f: number;
  play_heatmap: Record<string, number>;
  recent_activity: Activity[];
  last_activity: Date | null;
  updated_at: Date;
}

interface ProfileBaseRow extends PlayerStatsRow {
  id: string;
  username: string;
  country: string;
  region: string | null;
  description: string | null;
  avatar_url: string | null;
  created_at: Date;
}

// Titles and the mapper come from live JOINs, so renames show up everywhere
const PLAY_SELECT = `
  SELECT s.id, s.short_id, s.mapset_id, s.difficulty_name, s.pp, s.accuracy,
         s.score, s.max_combo, s.grade, s.mods, s.mod_settings, s.played_at,
         ${judgmentColumns("s.")},
         m.song_name, m.artist_name
  FROM scores s
  LEFT JOIN maps m ON m.mapset_id = s.mapset_id
`;

// Only the keys PlayCard.tsx shows, since a profile sends 200 plays
function playToFrontend(r: PlayRow) {
  return {
    sid: r.short_id || r.id.substring(0, 8),
    bid: r.mapset_id,
    bt: r.song_name || "Unknown Song",
    ba: r.artist_name || "Unknown Artist",
    diff: r.difficulty_name,
    pp: r.pp || 0,
    acc: r.accuracy || 0,
    sc: Number(r.score),
    cb: r.max_combo,
    gr: r.grade,
    mods: r.mods || [],
    modSettings: r.mod_settings ?? null,
    at: iso(r.played_at),
    judgments: judgmentsOf(r),
  };
}

async function pinnedPlaysOf(userId: string): Promise<ReturnType<typeof playToFrontend>[]> {
  const { rows } = await pool.query<PlayRow>(`
    ${PLAY_SELECT}
    JOIN pinned_scores p ON p.score_id = s.id AND p.user_id = s.user_id
    WHERE s.user_id = $1
    ORDER BY p.pinned_at, p.score_id`, [userId]);
  return rows.map(playToFrontend);
}

// Null for soft-banned players too
async function profileBase(userId: string, client: Queryable = pool): Promise<ProfileBaseRow | null> {
  const base = await client.query<ProfileBaseRow>(
    `SELECT u.id, u.username, u.country, u.region,
              u.description, u.avatar_url, u.created_at,
              ps.*
       FROM users u JOIN player_stats ps ON ps.user_id = u.id
       WHERE u.id = $1 AND u.deleted_at IS NULL AND u.banned = false`, [userId]);
  return base.rows[0] || null;
}

// The player's best ranked play per difficulty, top 100 by pp
async function topPlaysOf(userId: string, client: Queryable = pool): Promise<ReturnType<typeof playToFrontend>[]> {
  const { rows } = await client.query<PlayRow>(`
          WITH best AS (
            SELECT DISTINCT ON (s.mapset_id, s.difficulty_name) s.id
            FROM scores s WHERE s.user_id = $1 AND s.is_ranked
            ORDER BY s.mapset_id, s.difficulty_name, s.pp DESC NULLS LAST, s.played_at DESC, s.id DESC)
          ${PLAY_SELECT}
          WHERE s.id IN (SELECT id FROM best)
          ORDER BY s.pp DESC NULLS LAST LIMIT 100`, [userId]);
  return rows.map(playToFrontend);
}

async function recentPlaysOf(userId: string, client: Queryable = pool): Promise<ReturnType<typeof playToFrontend>[]> {
  const { rows } = await client.query<PlayRow>(`${PLAY_SELECT} WHERE s.user_id = $1 ORDER BY s.played_at DESC LIMIT 100`, [userId]);
  return rows.map(playToFrontend);
}

async function rankHistoryOf(userId: string, client: Queryable = pool): Promise<{ date: string; rank: number; pp: number }[]> {
  const { rows } = await client.query<{ date: string; rank: number; pp: number }>(`SELECT to_char(date, 'YYYY-MM-DD') AS date, rank, pp
                    FROM rank_history WHERE user_id = $1 ORDER BY date ASC`, [userId]);
  return rows;
}

async function followerCountOf(userId: string, client: Queryable = pool): Promise<number> {
  const { rows } = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM follows WHERE followed_id = $1`, [userId]);
  return rows[0].n;
}

async function topbarRow(userId: string, client: Queryable = pool): Promise<{ avatar_url: string | null; country: string; global_rank: number | null } | null> {
  const { rows } = await client.query<{ avatar_url: string | null; country: string; global_rank: number | null }>(
    `SELECT u.avatar_url, u.country, ps.global_rank
       FROM users u JOIN player_stats ps ON ps.user_id = u.id
       WHERE u.id = $1 AND u.deleted_at IS NULL`, [userId]);
  return rows[0] || null;
}

async function playerTotalPP(userId: string, client: Queryable = pool): Promise<{ total_pp: number } | null> {
  const { rows } = await client.query<{ total_pp: number }>(
    `SELECT total_pp FROM player_stats WHERE user_id = $1`, [userId]);
  return rows[0] || null;
}

export { pinnedPlaysOf, profileBase, topPlaysOf, recentPlaysOf, rankHistoryOf,
  followerCountOf, topbarRow, playerTotalPP,
};
