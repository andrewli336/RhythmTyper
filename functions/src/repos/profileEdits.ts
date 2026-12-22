// The writes for editing a profile: region, description, and avatar URL
import { pool, type Queryable } from "../db/pool";

async function setRegion(userId: string, region: string | null, client: Queryable = pool): Promise<void> {
  await client.query(`UPDATE users SET region = $2 WHERE id = $1`,
    [userId, region]);
}

async function setDescription(userId: string, description: string, client: Queryable = pool): Promise<void> {
  await client.query(`UPDATE users SET description = $2 WHERE id = $1`,
    [userId, description]);
}

async function setAvatarUrl(userId: string, avatarUrl: string, client: Queryable = pool): Promise<void> {
  await client.query(`UPDATE users SET avatar_url = $2 WHERE id = $1`, [userId, avatarUrl]);
}

export { setRegion, setDescription, setAvatarUrl };
