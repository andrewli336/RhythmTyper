// The formulas are slow, roughly quadratic, so they run on worker threads
// A timeout or a crashed worker is a server failure, and callers must never turn it into a 0
import path from "path";
import { createWorkerPool } from "../workerPool";
import type { FormulaKind, PPInputSource, StarInputSource } from "./formulaEval";

class FormulaWorkerError extends Error {}

export type FormulaJob =
  | { kind: "pp"; code: string; input: PPInputSource }
  | { kind: "star"; code: string; input: StarInputSource };

const pool = createWorkerPool<number>({
  // formulaWorker.ts when running from source, formulaWorker.js when compiled
  workerPath: path.join(__dirname, "formulaWorker" + path.extname(__filename)),
  // Sized for the 2-core server the API runs on
  size: 2,
  timeoutMs: 20 * 1000,
  resourceLimits: { maxOldGenerationSizeMb: 384 },
  ErrorClass: FormulaWorkerError,
  name: "formula",
});

// The kind picks the eval wrapper (formulaEval.ts)
function runFormula(kind: "pp", code: string, input: PPInputSource, options?: { timeoutMs?: number }): Promise<number>;
function runFormula(kind: "star", code: string, input: StarInputSource, options?: { timeoutMs?: number }): Promise<number>;
function runFormula(kind: FormulaKind, code: string, input: PPInputSource | StarInputSource, options?: { timeoutMs?: number }): Promise<number> {
  return pool.run({ kind, code, input }, options);
}

export { runFormula, FormulaWorkerError };
