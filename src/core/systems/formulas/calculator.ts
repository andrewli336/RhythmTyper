// Fetches and caches the pp and star rating formulas, whose source the worker runs

import { offlineDetector } from "../../services/offlineDetector";
import api from "../../services/api";
import { compileFormula } from "../../../../shared/compileFormula";
import type { PPFormula, StarRatingFormula } from './formulaRun';
import * as fallbackPPFormula from "./fallbacks/ppFormula";
import * as fallbackStarRatingFormula from "./fallbacks/starRatingFormula";

// The timeout turns a stalled connection into an error, so the fallback still runs
// The fallbacks are imported statically, because a dynamic import would load over that same
// stalled connection
const FORMULA_FETCH_TIMEOUT_MS = 5000;

type FormulaKind = 'pp' | 'starRating';

// null means we can't reach the API, so the bundled fallbacks get used
interface FormulaVersions {
  pp: string | null;
  starRating: string | null;
}

async function fetchFormulaCodeFromApi(type: FormulaKind, version: string): Promise<string> {
  const res = await api.fetchRaw(`/v2/formulas/${type}/${version}`, {
    signal: AbortSignal.timeout(FORMULA_FETCH_TIMEOUT_MS),
  }, { auth: false });
  if (!res.ok) throw new Error(`Formula ${type} v${version} not found (${res.status})`);
  const data = await res.json() as { code?: string };
  if (!data.code) throw new Error(`Formula ${type} v${version} missing code field`);
  return data.code;
}

const formulaCache: {
  pp: PPFormula | null;
  ppVersion: string | null;
  ppCode: string | null;
  starRating: StarRatingFormula | null;
  starVersion: string | null;
  starCode: string | null;
} = {
  pp: null,
  ppVersion: null,
  ppCode: null, // The source of `pp`, handed to the live PP worker
  starRating: null,
  starVersion: null,
  starCode: null // The source of `starRating`, passed to the formula worker
};

export async function getCurrentVersions(): Promise<FormulaVersions> {
  if (formulaCache.ppVersion && formulaCache.starVersion) {
    return {
      pp: formulaCache.ppVersion,
      starRating: formulaCache.starVersion
    };
  }

  // null sends loadFormula straight to the bundled fallback
  if (offlineDetector.isOffline()) {
    return { pp: null, starRating: null };
  }

  try {
    const res = await api.fetchRaw('/v2/formulas/current', {
      signal: AbortSignal.timeout(FORMULA_FETCH_TIMEOUT_MS),
    }, { auth: false });
    if (!res.ok) throw new Error(`formula versions fetch failed (${res.status})`);
    const data = await res.json() as { pp?: { version?: string }; starRating?: { version?: string } };
    // No current version means null (the bundled fallback), never a made-up one
    const pp = data.pp?.version || null;
    const starRating = data.starRating?.version || null;
    if (pp) formulaCache.ppVersion = pp;
    if (starRating) formulaCache.starVersion = starRating;
    return { pp, starRating };
  } catch (error) {
    console.error(error);
    // null rather than a made-up version, so loading doesn't wait through a second timeout
    // It isn't cached, so the next play tries again
    return { pp: null, starRating: null };
  }
}

const FORMULA_KINDS = {
  pp: { versionKey: 'ppVersion', codeKey: 'ppCode', label: 'PP', fallback: fallbackPPFormula as PPFormula },
  starRating: { versionKey: 'starVersion', codeKey: 'starCode', label: 'Star Rating', fallback: fallbackStarRatingFormula as StarRatingFormula },
} as const;

interface FormulaOf {
  pp: PPFormula;
  starRating: StarRatingFormula;
}

// If anything fails, falls back to the bundled formula without going to the network
async function loadFormula<K extends FormulaKind>(kind: K): Promise<FormulaOf[K]> {
  const { versionKey, codeKey, label, fallback } = FORMULA_KINDS[kind];
  const resolvedVersion = (await getCurrentVersions())[kind];

  // getCurrentVersions couldn't reach the API, so don't wait through a second timeout
  if (!resolvedVersion) return fallback as FormulaOf[K];

  if (formulaCache[kind] && formulaCache[versionKey] === resolvedVersion) {
    return formulaCache[kind] as FormulaOf[K];
  }

  try {
    const code = await fetchFormulaCodeFromApi(kind, resolvedVersion);

    const formula = compileFormula(code, label) as FormulaOf[K];

    (formulaCache as Record<K, FormulaOf[K] | null>)[kind] = formula;
    formulaCache[versionKey] = resolvedVersion;
    formulaCache[codeKey] = code;
    return formula;
  } catch (error) {
    console.error(error);
    // Don't cache the fallback, or one hiccup sticks the session on the older bundled formula
    return fallback as FormulaOf[K];
  }
}

const loadPPFormula = (): Promise<PPFormula> => loadFormula('pp');
const loadStarRatingFormula = (): Promise<StarRatingFormula> => loadFormula('starRating');

// For the live PP worker, which gets the source text because a function can't be posted to it
// `code: null` means the bundled fallback
export async function getPPFormulaSource(): Promise<{ code: string | null }> {
  const formula = await loadPPFormula();
  if (formula === fallbackPPFormula) return { code: null };
  return { code: formulaCache.ppCode };
}

// For the formula worker, where `code: null` means the bundled fallback
export async function getStarRatingFormulaSource(): Promise<{ code: string | null }> {
  const formula = await loadStarRatingFormula();
  if (formula === fallbackStarRatingFormula) return { code: null };
  return { code: formulaCache.starCode };
}

