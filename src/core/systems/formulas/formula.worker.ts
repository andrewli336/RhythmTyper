// Runs the roughly quadratic star rating and pp formulas off the main thread

import { compileFormula } from '../../../../shared/compileFormula';
import { runStarRating, runPP } from './formulaRun';
import * as fallbackPPFormula from './fallbacks/ppFormula';
import * as fallbackStarRatingFormula from './fallbacks/starRatingFormula';
import type { ModRef } from '../../../../shared/types';
import type { PPFormula, StarRatingFormula } from './formulaRun';
import type { FormulaDifficulty, FormulaMetadata, PPParams } from './ppScoreData';

export type FormulaRequestKind = 'starRating' | 'pp';

export type FormulaWorkerRequest =
  | { id: number; kind: 'starRating'; code: string | null; args: [difficulty: FormulaDifficulty, metadata: FormulaMetadata, mods?: readonly ModRef[]] }
  | { id: number; kind: 'pp'; code: string | null; args: [params: PPParams] };

export type FormulaWorkerReply = { id: number; value: number } | { id: number; error: string };

// The client's tsconfig has the DOM lib, not WebWorker, so this types the worker scope we read
interface FormulaWorkerScope {
  onmessage: ((event: MessageEvent<FormulaWorkerRequest>) => void) | null;
  postMessage(message: FormulaWorkerReply): void;
}
const scope = self as unknown as FormulaWorkerScope;

type Formula = StarRatingFormula | PPFormula;

const KINDS: Record<FormulaRequestKind, { label: string; fallback: Formula; run: (formula: never, ...args: never[]) => number }> = {
  starRating: { label: 'Star Rating', fallback: fallbackStarRatingFormula, run: runStarRating },
  pp: { label: 'PP', fallback: fallbackPPFormula, run: runPP },
};

// The last compiled formula for each kind, since the source hardly ever changes during a session
const compiled: Partial<Record<FormulaRequestKind, { code: string; formula: Formula }>> = {};

const formulaFor = (kind: FormulaRequestKind, code: string | null): Formula => {
  const { label, fallback } = KINDS[kind];
  if (!code) return fallback;
  if (compiled[kind]?.code !== code) {
    compiled[kind] = { code, formula: compileFormula(code, label) };
  }
  return compiled[kind].formula;
};

scope.onmessage = ({ data: { id, kind, code, args } }) => {
  try {
    const value = (KINDS[kind].run as (formula: Formula, ...args: unknown[]) => number)(formulaFor(kind, code), ...args);
    scope.postMessage({ id, value });
  } catch (error) {
    scope.postMessage({ id, error: (error as Error)?.message || String(error) });
  }
};
