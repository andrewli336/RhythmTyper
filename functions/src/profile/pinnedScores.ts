// Up to MAX_PINNED_SCORES of a player's own scores, shown on their profile
import { withTxn } from "../db/txn";
import { httpError } from "../http/appError";

const MAX_PINNED_SCORES = 5;

// Idempotent, so pinning or unpinning twice is the same as once
async function setScorePinned(uid: string, scoreId: string, pinned: boolean): Promise<{ pinned: boolean }> {
  return withTxn(async (c) => {
    // One pin at a time per user, so two requests can't both take the last slot
    await c.query(`SELECT 1 FROM users WHERE id = $1 FOR UPDATE`, [uid]);
    const owned = await c.query(
      `SELECT 1 FROM scores WHERE id = $1 AND user_id = $2`, [scoreId, uid]);
    if (!owned.rows.length) throw httpError(404, "Score not found");

    if (!pinned) {
      await c.query(
        `DELETE FROM pinned_scores WHERE user_id = $1 AND score_id = $2`, [uid, scoreId]);
      return { pinned: false };
    }

    const { rows } = await c.query<{ n: number; already: boolean | null }>(
      `SELECT count(*)::int AS n,
              bool_or(score_id = $2) AS already
       FROM pinned_scores WHERE user_id = $1`, [uid, scoreId]);
    if (rows[0].already) return { pinned: true };
    if (rows[0].n >= MAX_PINNED_SCORES) {
      throw httpError(409, `You can pin up to ${MAX_PINNED_SCORES} scores`);
    }
    await c.query(
      `INSERT INTO pinned_scores (user_id, score_id) VALUES ($1, $2)`, [uid, scoreId]);
    return { pinned: true };
  });
}

export { setScorePinned };
