// Rebuilds the schema once per run, with a one-off client because it runs in its own process
import fs from "fs";
import path from "path";
import { Client } from "pg";

export default async function pgGlobalSetup() {
  // If it's not set, it's the local test database that `npm run setup` creates (setupPgEnv.ts)
  const url = process.env.DATABASE_URL_TEST || "postgresql://localhost:5432/rhythm_typer_test";
  if (!new URL(url).pathname.includes("test")) {
    throw new Error("refusing to rebuild schema on a non-test database");
  }
  const schema = fs.readFileSync(
    path.join(__dirname, "..", "..", "db", "schema.sql"), "utf8");
  const client = new Client({ connectionString: url });
  await client.connect();
  await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await client.query(schema);
  await client.end();
}
