import { Pool, type PoolClient } from "pg";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set — the server cannot start without it");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10, // Per process, kept well under Postgres's max_connections
  connectionTimeoutMillis: 5000, // When the pool is full, the request gets a 500 instead of hanging
});

// Without a listener, an idle client's 'error', such as Postgres restarting, takes the API down
pool.on("error", (error) => console.error(error));

// Either the pool or a transaction's client
export type Queryable = Pool | PoolClient;

export { pool };
