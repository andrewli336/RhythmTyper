#!/usr/bin/env node
// Sets up local development: dependencies, the dev and test databases, the schema,
// the formulas and the replay judge
// It's safe to run again
//
//   npm run setup                     first time, or after pulling
//   npm run setup -- --reset          wipe the dev database and start over
//   npm run setup -- --admin <name>   make a local account an admin
//
// Reads functions/.env.development, though a DATABASE_URL set in the shell wins
// Needs Node 22.18+ and Postgres
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const functionsDir = path.join(root, 'functions');
const args = process.argv.slice(2);
const step = (msg: string) => console.log(`\n▸ ${msg}`);

function fail(msg: string): never {
  console.error(`\n✗ ${msg}`);
  process.exit(1);
}

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 18)) {
  fail(`Node 22.18 or newer is needed (you have ${process.versions.node}).`);
}

function envFile(file: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}
const devEnv = envFile(path.join(functionsDir, '.env.development'));
const devUrl = process.env.DATABASE_URL || devEnv.DATABASE_URL;
const testUrl = process.env.DATABASE_URL_TEST || devUrl.replace(/\/[^/?]+(\?|$)/, '/rhythm_typer_test$1');

// --reset and --admin must never reach a production DATABASE_URL, so only a database
// named for dev or test is accepted
for (const url of [devUrl, testUrl]) {
  const name = new URL(url).pathname.slice(1);
  if (!/dev|test/i.test(name)) fail(`refusing to touch database "${name}": its name must contain "dev" or "test" (is DATABASE_URL set in your shell?)`);
}

if (!existsSync(path.join(functionsDir, 'node_modules'))) {
  step('Installing the API dependencies (functions/)');
  execSync('npm install --no-audit --no-fund', { cwd: functionsDir, stdio: 'inherit' });
}
const triggersDir = path.join(root, 'triggers');
if (!existsSync(path.join(triggersDir, 'node_modules'))) {
  step('Installing the multiplayer triggers\' dependencies (triggers/)');
  execSync('npm install --no-audit --no-fund', { cwd: triggersDir, stdio: 'inherit' });
}
// pg is the API's dependency, so its types can't be reached from here
interface QueryResult<R> {
  rowCount: number | null;
  rows: R[];
}
interface PgClient {
  connect(): Promise<void>;
  query<R = Record<string, unknown>>(text: string, values?: unknown[]): Promise<QueryResult<R>>;
  end(): Promise<void>;
}
const require = createRequire(path.join(functionsDir, 'package.json'));
const { Client } = require('pg') as { Client: new (options: { connectionString: string }) => PgClient };

async function connect(url: string): Promise<PgClient> {
  const client = new Client({ connectionString: url });
  try {
    await client.connect();
  } catch (error) {
    fail(`Can't reach Postgres at ${url.replace(/:[^:@/]*@/, ':***@')}: ${(error as Error).message}\n` +
      '  Is it running? (macOS: brew install postgresql@18 && brew services start postgresql@18)');
  }
  return client;
}

async function ensureDatabase(url: string): Promise<void> {
  const name = new URL(url).pathname.slice(1);
  const admin = await connect(url.replace(/\/[^/?]+(\?|$)/, '/postgres$1'));
  const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
  if (!rowCount) {
    await admin.query(`CREATE DATABASE "${name}"`);
    console.log(`  created ${name}`);
  }
  // dailySnapshot stamps rank_history with current_date, and two tests need it in UTC
  await admin.query(`ALTER DATABASE "${name}" SET timezone = 'UTC'`);
  await admin.end();
}

// The client's fallback formulas are plain JS once you strip `export `, which
// is how the test suite seeds them too
function fallbackFormula(file: string): string {
  return readFileSync(path.join(root, 'src/core/systems/formulas/fallbacks', file), 'utf8')
    .replace(/^export\s+/m, '');
}

async function setupDevDatabase() {
  step('Preparing the databases');
  await ensureDatabase(devUrl);
  await ensureDatabase(testUrl);

  const db = await connect(devUrl);
  if (args.includes('--reset')) {
    await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    console.log('  wiped the dev database');
  }
  const { rows: [{ exists }] } = await db.query<{ exists: boolean }>("SELECT to_regclass('public.users') IS NOT NULL AS exists");
  if (!exists) {
    await db.query(readFileSync(path.join(root, 'db/schema.sql'), 'utf8'));
    for (const [type, file] of [['pp', 'ppFormula.js'], ['star_rating', 'starRatingFormula.js']]) {
      await db.query(
        `INSERT INTO formulas (type, version, name, code, is_active) VALUES ($1, 'local', 'Default (local)', $2, true)`,
        [type, fallbackFormula(file)]);
      await db.query(`INSERT INTO formula_current (type, version) VALUES ($1, 'local')`, [type]);
    }
    console.log('  loaded db/schema.sql and the default pp and star rating formulas');
  } else {
    console.log('  dev database already has the schema (use --reset to start over)');
  }
  await db.end();
}

async function makeAdmin(username: string): Promise<void> {
  const db = await connect(devUrl);
  const { rows } = await db.query<{ username: string }>(
    `UPDATE users SET is_admin = true, is_nominator = true, is_rank_manager = true
      WHERE lower(username) = lower($1) AND deleted_at IS NULL RETURNING username`, [username]);
  await db.end();
  if (!rows.length) fail(`No local account named "${username}". Sign up in the app first.`);
  console.log(`✓ ${rows[0].username} is now an admin, nominator and rank manager.`);
}

const adminAt = args.indexOf('--admin');
if (adminAt !== -1) {
  if (!args[adminAt + 1]) fail('Usage: npm run setup -- --admin <username>');
  await makeAdmin(args[adminAt + 1]);
  process.exit(0);
}

await setupDevDatabase();

step('Building the replay judge (functions/build/)');
execSync('node scripts/build-headless-replay.ts', { cwd: root, stdio: 'inherit' });

console.log(`
✓ Ready. Start everything with

    npm run dev:all

or each part in its own terminal: npm run dev:emulators, npm run dev:api, npm run dev.
Then open http://localhost:5173. Backend tests: npm run test:api`);
