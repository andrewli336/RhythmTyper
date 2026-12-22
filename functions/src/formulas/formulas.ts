// The pp and star formulas, cached for 60 seconds
// An error inside a formula gives 0, but a failure to load it or a worker failure always throws
// They run on workers, and the main thread compiles them only so a broken one fails at load
import { pool } from "../db/pool";
import { COMPILE, type PPInputSource, type StarInputSource } from "./formulaEval";
import { runFormula, FormulaWorkerError } from "./formulaPool";

// A loaded formula: its version and code, and when the cache last checked it
interface LoadedFormula {
  version: string;
  updatedAt: number;
  code: string;
  checkedAt: number;
}

interface FormulaRow {
  version: string;
  updated_at: Date;
  code: string;
}

interface PPOptions extends PPInputSource {
  throwOnError?: boolean;
  formula?: LoadedFormula | null;
}

const TTL_MS = 60 * 1000;
let ppCache: LoadedFormula | null = null;
let starCache: LoadedFormula | null = null;

async function loadPPFormula(): Promise<LoadedFormula> {
  const now = Date.now();
  if (ppCache && now - ppCache.checkedAt < TTL_MS) return ppCache;

  const { rows } = await pool.query<FormulaRow>(
    `SELECT fc.version, fc.updated_at, f.code
     FROM formula_current fc
     JOIN formulas f ON f.type = fc.type AND f.version = fc.version AND f.deleted_at IS NULL
     WHERE fc.type = 'pp'`);
  if (!rows.length) throw new Error("PP formula not found in database");

  const { version, updated_at, code } = rows[0];
  const stamp = updated_at.getTime();
  if (ppCache && ppCache.version === version && ppCache.updatedAt === stamp) {
    ppCache.checkedAt = now;
    return ppCache;
  }

  COMPILE.pp(code);
  ppCache = { version, updatedAt: stamp, code, checkedAt: now };
  return ppCache;
}

// Errors and non-finite results give 0 unless throwOnError is set
// The recalc sets it, since a 0 would overwrite a stored pp
// `formula` pins one version for long jobs
async function calculatePP({ notes, typingSections, overallDifficulty, accuracy, judgments, mods,
  rate = null, inSeconds = false, fixedOD = null, throwOnError = false, formula: pinned = null }: PPOptions): Promise<{ pp: number; version: string }> {
  const formula = pinned || await loadPPFormula(); // loader errors are passed on

  try {
    const pp = await runFormula("pp", formula.code,
      { notes, typingSections, overallDifficulty, accuracy, judgments, mods, rate, inSeconds, fixedOD });
    if (!Number.isFinite(pp)) throw new Error("formula returned non-finite pp");
    return { pp, version: formula.version };
  } catch (error) {
    if (throwOnError || error instanceof FormulaWorkerError) throw error;
    console.error(error);
    return { pp: 0, version: formula.version };
  }
}

// The eval wrapper differs from pp's, see formulaEval.ts
async function loadStarFormula(): Promise<LoadedFormula> {
  const now = Date.now();
  if (starCache && now - starCache.checkedAt < TTL_MS) return starCache;

  const { rows } = await pool.query<FormulaRow>(
    `SELECT fc.version, fc.updated_at, f.code
     FROM formula_current fc
     JOIN formulas f ON f.type = fc.type AND f.version = fc.version AND f.deleted_at IS NULL
     WHERE fc.type = 'star_rating'`);
  if (!rows.length) throw new Error("Star rating formula not found in database");

  const { version, updated_at, code } = rows[0];
  const stamp = updated_at.getTime();
  if (starCache && starCache.version === version && starCache.updatedAt === stamp) {
    starCache.checkedAt = now;
    return starCache;
  }

  COMPILE.star(code);
  starCache = { version, updatedAt: stamp, code, checkedAt: now };
  return starCache;
}

// Runtime errors return 0 unless throwOnError (the star recalc's)
async function calculateStarRating({ difficulty, metadata, mods = [], throwOnError = false }: StarInputSource & { throwOnError?: boolean }): Promise<number> {
  const formula = await loadStarFormula();
  try {
    const sr = await runFormula("star", formula.code, { difficulty, metadata, mods });
    if (!Number.isFinite(sr)) throw new Error("formula returned non-finite star rating");
    return sr;
  } catch (error) {
    if (throwOnError || error instanceof FormulaWorkerError) throw error;
    console.error(error);
    return 0;
  }
}

async function getFormulaVersions(): Promise<Record<string, { version: string; updatedAt: string }>> {
  const { rows } = await pool.query<{ type: string; version: string; updated_at: Date }>(
    `SELECT type, version, updated_at FROM formula_current`);
  const out: Record<string, { version: string; updatedAt: string }> = {};
  for (const r of rows) out[r.type] = { version: r.version, updatedAt: r.updated_at.toISOString() };
  return out;
}

function clearFormulaCache(): void {
  ppCache = null;
  starCache = null;
}

export {
  loadPPFormula, calculatePP,
  loadStarFormula, calculateStarRating,
  getFormulaVersions, clearFormulaCache,
};
