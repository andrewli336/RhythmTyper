// Bumps content_updated_at on the player's maps, since clients keep the mapper name from the .rtm
// and only the status sync updates it
import { withTxn } from "../db/txn";
import { USERNAME_REGEX } from "../../../shared/username";
import { httpError } from "../http/appError";

interface RenameResult {
  userId: string;
  oldUsername: string;
  username: string;
  mapsUpdated: number | null;
}

async function renameUser(userId: unknown, newUsername: unknown): Promise<RenameResult> {
  if (!userId || typeof newUsername !== "string") {
    throw httpError(400, "userId and newUsername required");
  }
  if (!USERNAME_REGEX.test(newUsername)) {
    throw httpError(400, "Invalid username format");
  }

  return withTxn(async (c) => {
    const { rows } = await c.query<{ username: string }>(
      `SELECT username FROM users WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`, [userId]);
    if (!rows.length) throw httpError(404, "User not found");
    const oldUsername = rows[0].username;
    if (oldUsername === newUsername) {
      throw httpError(400, "That is already their username");
    }

    // Other players' current and former names are taken, but the player's own aren't, so a rename
    // (or a casing change) can be undone
    const taken = await c.query(
      `SELECT 1 FROM users WHERE lower(username) = lower($1) AND id <> $2 AND deleted_at IS NULL
       UNION ALL
       SELECT 1 FROM username_history WHERE lower(old_username) = lower($1) AND user_id <> $2`,
      [newUsername, userId]);
    if (taken.rowCount! > 0) throw httpError(409, "Username not available");

    try {
      await c.query(`UPDATE users SET username = $2 WHERE id = $1`, [userId, newUsername]);
    } catch (e) {
      // Someone signing up at the same time took it between the check and the write
      if ((e as { code?: string }).code === "23505") throw httpError(409, "Username not available");
      throw e;
    }
    await c.query(
      `INSERT INTO username_history (user_id, old_username, new_username) VALUES ($1, $2, $3)`,
      [userId, oldUsername, newUsername]);
    const maps = await c.query(
      `UPDATE maps SET content_updated_at = now()
       WHERE mapper_id = $1 AND deleted_at IS NULL`, [userId]);

    return { userId: userId as string, oldUsername, username: newUsername, mapsUpdated: maps.rowCount };
  });
}

export { renameUser };
