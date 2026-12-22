// Reads for scores and the shapes they're sent back in
import { pool, type Queryable } from "../db/pool";
import { iso } from "../http/iso";
import { judgmentColumns, judgmentsOf, type JudgmentRow } from "../db/judgments";
import type { ModSettings } from "../score/scoreValidation";

interface ScoreRow extends JudgmentRow {
  id: string;
  short_id: string | null;
  user_id: string;
  mapset_id: string;
  difficulty_id: string | null;
  difficulty_name: string;
  score: string;
  accuracy: number;
  pp: number | null;
  max_combo: number;
  grade: string | null;
  mods: string[];
  is_ranked: boolean;
  star_rating: number | null;
  od: number | null;
  pp_version: string | null;
  replay_id: string | null;
  played_at: Date;
  failed: boolean | null;
  unranked: boolean;
  mod_settings: ModSettings | null;
}

interface ScoreDetailRow extends ScoreRow {
  song_name: string | null;
  artist_name: string | null;
  username: string | null;
  is_pinned?: boolean;
}

interface FirstPlaceRow extends JudgmentRow {
  mapset_id: string;
  difficulty_name: string;
  achieved_at: Date | null;
  is_tied: boolean;
  short_id: string | null;
  pp: number | null;
  accuracy: number | null;
  score: number | null;
  max_combo: number | null;
  grade: string | null;
  mods: string[] | null;
  song_name: string | null;
  artist_name: string | null;
}

// A score as GET /v2/score/:scoreId returns it
function scoreDetail(s: ScoreDetailRow) {
  return {
    scoreId: s.id,
    shortId: s.short_id,
    userId: s.user_id,
    username: s.username || "Unknown",
    mapId: s.mapset_id,
    mapTitle: s.song_name || "Unknown Song",
    mapArtist: s.artist_name || "Unknown Artist",
    difficultyName: s.difficulty_name,
    difficultyId: s.difficulty_id,
    score: Number(s.score),
    accuracy: s.accuracy,
    pp: s.pp,
    maxCombo: s.max_combo,
    grade: s.grade,
    mods: s.mods || [],
    // The unranked mods' values (custom rate/OD, placement seed), or null if there aren't any
    modSettings: s.mod_settings ?? null,
    isRanked: s.is_ranked,
    playedAt: iso(s.played_at),
    judgments: judgmentsOf(s),
    hasReplay: !!s.replay_id,
    isPinned: !!s.is_pinned,
  };
}

// This says `score` where the other shapes say `sc`, but bots read this key, so it stays
function firstPlaceEntry(r: FirstPlaceRow) {
  return {
    sid: r.short_id,
    bid: r.mapset_id,
    bt: r.song_name || "Unknown Song",
    ba: r.artist_name || "Unknown Artist",
    diff: r.difficulty_name,
    acc: r.accuracy,
    pp: r.pp,
    score: r.score,
    at: iso(r.achieved_at),
    mods: r.mods || [],
    cb: r.max_combo,
    gr: r.grade,
    judgments: judgmentsOf(r),
    isTiedFor1st: r.is_tied,
  };
}

// The newest score with this shortId, optionally only that user's
async function scoreByShortId(shortId: string, userId: string | null | undefined, client: Queryable = pool): Promise<{ id: string; user_id: string } | null> {
  const { rows } = await client.query<{ id: string; user_id: string }>(
      `SELECT id, user_id FROM scores
       WHERE short_id = $1 ${userId ? "AND user_id = $2" : ""}
       ORDER BY played_at DESC LIMIT 1`,
      userId ? [shortId, userId] : [shortId]);
  return rows[0] || null;
}

async function scoreDetailById(scoreId: string, client: Queryable = pool): Promise<ReturnType<typeof scoreDetail> | null> {
  const { rows } = await client.query<ScoreDetailRow>(
      `SELECT s.*, m.song_name, m.artist_name, u.username,
              EXISTS (SELECT 1 FROM pinned_scores p
                      WHERE p.score_id = s.id AND p.user_id = s.user_id) AS is_pinned
       FROM scores s
       LEFT JOIN maps m ON m.mapset_id = s.mapset_id
       LEFT JOIN users u ON u.id = s.user_id
       WHERE s.id = $1`, [scoreId]);
  return rows.length ? scoreDetail(rows[0]) : null;
}

async function firstPlaceScoresOf(userId: string, client: Queryable = pool): Promise<ReturnType<typeof firstPlaceEntry>[]> {
  const { rows } = await client.query<FirstPlaceRow>(
      `SELECT fp.mapset_id, fp.difficulty_name, fp.achieved_at, fp.is_tied,
              s.short_id, s.pp::float8 AS pp, s.accuracy::float8 AS accuracy,
              s.score::float8 AS score, s.max_combo, s.grade, s.mods,
              ${judgmentColumns("s.")},
              m.song_name, m.artist_name
       FROM first_places fp
       LEFT JOIN scores s ON s.id = fp.score_id
       LEFT JOIN maps m ON m.mapset_id = fp.mapset_id
       WHERE fp.user_id = $1
       ORDER BY fp.achieved_at DESC NULLS LAST`, [userId]);
  return rows.map(firstPlaceEntry);
}

export { scoreByShortId, scoreDetailById, firstPlaceScoresOf };
