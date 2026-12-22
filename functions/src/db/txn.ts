// Runs fn(client) inside BEGIN/COMMIT on a single pooled connection
import type { PoolClient } from "pg";
import { pool } from "./pool";

// A connection whose ROLLBACK fails is destroyed rather than pooled mid-transaction
async function withTxn<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query("BEGIN");
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK").catch((rollbackError: unknown) => {
      broken = rollbackError instanceof Error ? rollbackError : new Error(String(rollbackError));
    });
    throw e;
  } finally {
    client.release(broken);
  }
}

export { withTxn };
