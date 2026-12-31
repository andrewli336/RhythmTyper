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
// Needs Node 22.18+, Postgres 16+ and Java 21+ (for the Firebase emulators)
import { execSync, spawnSync } from 'node:child_process';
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

function databaseName(url: string, label: string): string {
  let name: string;
  try {
    name = new URL(url).pathname.slice(1);
  } catch {
    fail(`${label} is not a valid URL. If your Postgres password has special characters (such as @, #, %, : or /), URL-encode them first.`);
  }
  if (!name || name.includes('/') || name.includes('@')) {
    fail(`${label} does not have a valid database name. If your Postgres password has special characters (such as @, #, %, : or /), URL-encode them first.`);
  }
  return name;
}

function redactUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.password) parsed.password = '***';
    return parsed.toString();
  } catch {
    return url.replace(/(^[^:]+:\/\/[^/@:]*:)[\s\S]*(@)/, '$1***$2');
  }
}

// --reset and --admin must never reach a production DATABASE_URL, so only a database
// named for dev or test is accepted
for (const [label, url] of [['DATABASE_URL', devUrl], ['DATABASE_URL_TEST', testUrl]] as const) {
  const name = databaseName(url, label);
  if (!/dev|test/i.test(name)) fail(`refusing to touch database "${name}": its name must contain "dev" or "test" (is ${label} set in your shell?)`);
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

interface PgError extends Error {
  code?: string;
  errors?: { code?: string; message?: string }[];
}

function errorCodes(error: PgError): string[] {
  const codes: string[] = [];
  if (error.code) codes.push(error.code);
  if (Array.isArray(error.errors)) {
    for (const inner of error.errors) {
      if (inner.code) codes.push(inner.code);
    }
  }
  return codes;
}

// Node 22's dual-stack localhost connect throws an AggregateError with an empty message
function errorMessage(error: PgError): string {
  if (error.message) return error.message;
  if (Array.isArray(error.errors)) {
    const parts = [...new Set(error.errors.map((e) => e.message || e.code).filter(Boolean))];
    if (parts.length) return parts.join(', ');
  }
  return error.code || 'connection failed';
}

function isAuthError(codes: string[], detail: string): boolean {
  return codes.includes('28P01') || codes.includes('28000') ||
    /password|authentication|role .* does not exist|sasl/i.test(detail);
}

function postgresHint(authError: boolean): string {
  if (authError) {
    if (process.platform === 'win32') {
      return '  Postgres rejected the login. By default this script connects without a user or password.\n' +
        '  In PowerShell, replace <password> with the password you chose for the postgres user during\n' +
        '  installation, then run npm run setup and npm run dev:all in the same window:\n' +
        '    $env:DATABASE_URL = "postgresql://postgres:<password>@localhost:5432/rhythm_typer_dev"';
    }
    if (process.platform === 'linux') {
      return '  Postgres rejected the login. Create a superuser role and choose a password when prompted:\n' +
        '    sudo -iu postgres createuser -sP "$USER"\n' +
        '  then replace <password> with that password before running npm run setup and npm run dev:all:\n' +
        '    export DATABASE_URL="postgresql://$USER:<password>@localhost:5432/rhythm_typer_dev"';
    }
    return '  Postgres rejected the login. Export DATABASE_URL with your Postgres user and password\n' +
      '  before npm run setup and npm run dev:all:\n' +
      '    export DATABASE_URL="postgresql://<user>:<password>@localhost:5432/rhythm_typer_dev"';
  }
  if (process.platform === 'win32') {
    return '  Is PostgreSQL installed and running?\n' +
      '  Install PostgreSQL 16+ from https://www.postgresql.org/download/windows/ (choosing a password\n' +
      '  for the postgres user), check the postgresql service in Services (services.msc), then set\n' +
      '  DATABASE_URL in PowerShell replacing <password> with that password:\n' +
      '    $env:DATABASE_URL = "postgresql://postgres:<password>@localhost:5432/rhythm_typer_dev"';
  }
  if (process.platform === 'linux') {
    return '  Is PostgreSQL running? Start the service (for example: sudo systemctl start postgresql),\n' +
      '  create a role with a password (sudo -iu postgres createuser -sP "$USER"), and export DATABASE_URL.';
  }
  return '  Is it running? (macOS: brew install postgresql@18 && brew services start postgresql@18)';
}

async function connect(url: string): Promise<PgClient> {
  const client = new Client({ connectionString: url });
  try {
    await client.connect();
  } catch (error) {
    const pgError = error as PgError;
    const detail = errorMessage(pgError);
    const authError = isAuthError(errorCodes(pgError), detail);
    const heading = authError ? 'Could not sign in to Postgres at' : 'Can\'t reach Postgres at';
    fail(`${heading} ${redactUrl(url)}: ${detail}\n${postgresHint(authError)}`);
  }
  return client;
}

// The Firebase emulators need Java, so warn early without blocking backend-only test runs
function checkJava(): void {
  const res = spawnSync('java', ['-version'], { encoding: 'utf8' });
  if (res.error || res.status !== 0) {
    console.warn('\n! Java 21 or newer is not on PATH — npm run dev:emulators and npm run dev:all need it (https://adoptium.net/).');
    return;
  }
  const output = `${res.stderr ?? ''}\n${res.stdout ?? ''}`;
  const match = output.match(/version "(\d+)(?:\.(\d+))?/);
  if (!match) return;
  const javaMajor = Number(match[1]) === 1 && match[2] ? Number(match[2]) : Number(match[1]);
  if (javaMajor < 21) {
    console.warn(`\n! Found Java ${javaMajor}; the Firebase emulators need Java 21 or newer (https://adoptium.net/).`);
  }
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

checkJava();
await setupDevDatabase();

step('Building the replay judge (functions/build/)');
execSync('node scripts/build-headless-replay.ts', { cwd: root, stdio: 'inherit' });

const dbNote = process.env.DATABASE_URL
  ? '\n\nKeep DATABASE_URL set in this shell when starting the game so the API uses the same Postgres login.'
  : '';

console.log(`
✓ Ready. Start everything with

    npm run dev:all

or each part in its own terminal: npm run dev:emulators, npm run dev:api, npm run dev.${dbNote}

Then open http://localhost:5173. Backend tests: npm run test:api`);
