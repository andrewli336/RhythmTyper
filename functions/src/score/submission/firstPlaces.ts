// The board reads a submit makes: the previous #1 and the first places update
// They run after the row locks are taken
import type { PoolClient } from "pg";
import type { SqlScope } from "../../db/boardScope";
import type { Activity } from "../../db/activity";
import type { PlayDifficulty } from "./playChecks";

interface BoardEntry {
  user_id: string;
  score_id: string;
  score: number;
  played_at: Date;
  position: string;
}

// Limited to the map's current status, like the public board, so #1 always matches it
const boardSql = (era: SqlScope): string => `
  SELECT s.user_id, s.id AS score_id, s.score::float8 AS score, s.played_at,
         row_number() OVER (ORDER BY s.score DESC, s.played_at ASC, s.id ASC) AS position
  FROM (
    SELECT DISTINCT ON (user_id) user_id, id, score, played_at
    FROM scores
    WHERE mapset_id = $1 AND difficulty_name = $2 AND ${era.sql}
    ORDER BY user_id, score DESC, played_at ASC, id ASC
  ) s
  JOIN users u ON u.id = s.user_id
  WHERE u.banned = false AND u.deleted_at IS NULL
`;

async function previousFirstOf(c: PoolClient, boardEra: SqlScope): Promise<BoardEntry | null> {
  return (await c.query<BoardEntry>(`${boardSql(boardEra)} ORDER BY position LIMIT 1`,
    boardEra.params)).rows[0] || null;
}

// T7: also returns the activity for the new #1 and the one who lost it, if any
async function maintainFirstPlaces(c: PoolClient, {
  boardEra, previousFirst, userId, username, mapId, difficultyName, scoreId,
  calculatedPP, d,
}: {
  boardEra: SqlScope;
  previousFirst: BoardEntry | null;
  userId: string;
  username: string;
  mapId: string;
  difficultyName: string;
  scoreId: string;
  calculatedPP: number | null;
  d: PlayDifficulty;
}): Promise<{ achievedActivity: Activity | null; lostFirstPlaceActivity: { loserId: string; activity: Activity } | null }> {
  let achievedActivity: Activity | null = null;
  let lostFirstPlaceActivity: { loserId: string; activity: Activity } | null = null;
  const board = (await c.query<BoardEntry>(
    `WITH board AS (${boardSql(boardEra)})
     SELECT * FROM board
     WHERE position <= 50 OR score = (SELECT max(score) FROM board)`,
    boardEra.params)).rows;
  if (board.length) {
    const topScore = board.find((r) => Number(r.position) === 1)!.score;
    const tied = board.filter((r) => r.score === topScore);
    const hasTieAtTop = tied.length >= 2;
    const tiedIds = new Set(tied.map((r) => r.user_id));

    // A tie of more than 50 pushes some winners past position 50, which is why the rows above
    // are read by top score
    if (tiedIds.has(userId)) {
      // Replace all the rows with the winners, since deleting only previousFirst would leave
      // the other holder of a broken tie behind
      // Delete before writing, so two untied #1s never exist at once
      await c.query(
        `DELETE FROM first_places
         WHERE mapset_id = $1 AND difficulty_name = $2
           AND user_id <> ALL ($3::text[])`,
        [mapId, difficultyName, [...tiedIds]]);

      await c.query(
        `INSERT INTO first_places (user_id, mapset_id, difficulty_name, score_id, achieved_at, is_tied)
         VALUES ($1,$2,$3,$4, now(), $5)
         ON CONFLICT (user_id, mapset_id, difficulty_name)
         DO UPDATE SET score_id = EXCLUDED.score_id,
                       achieved_at = EXCLUDED.achieved_at,
                       is_tied = EXCLUDED.is_tied`,
        [userId, mapId, difficultyName, scoreId, hasTieAtTop]);

      if (hasTieAtTop) {
        for (const t of tied) {
          if (t.user_id === userId) continue;
          await c.query(
            `INSERT INTO first_places (user_id, mapset_id, difficulty_name, score_id, achieved_at, is_tied)
             VALUES ($1,$2,$3,$4,$5, true)
             ON CONFLICT (user_id, mapset_id, difficulty_name)
             DO UPDATE SET is_tied = true`,
            [t.user_id, mapId, difficultyName, t.score_id, t.played_at]);
        }
      } else if (previousFirst?.user_id !== userId) {
        // Beating your own #1 isn't a new one
        achievedActivity = {
          type: "achieved_first_place",
          mapId, difficultyName,
          mapTitle: d.song_name, mapArtist: d.artist_name,
          pp: calculatedPP,
          timestamp: new Date().toISOString(),
        };
      }

      if (previousFirst && !tiedIds.has(previousFirst.user_id) && !hasTieAtTop) {
        lostFirstPlaceActivity = {
          loserId: previousFirst.user_id,
          activity: {
            type: "lost_first_place",
            mapId, difficultyName,
            mapTitle: d.song_name, mapArtist: d.artist_name,
            takenByUserId: userId, takenByUsername: username,
            timestamp: new Date().toISOString(),
          },
        };
      }
    }
  }
  return { achievedActivity, lostFirstPlaceActivity };
}

export { previousFirstOf, maintainFirstPlaces };
