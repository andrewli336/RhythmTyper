// One job at a time, recompiling only when the code changes, and transforming raw
// inputs here so that work stays off the main thread too
import { serveJobs } from "../workerPool";
import { COMPILE, INPUT, type Calculate, type FormulaKind } from "./formulaEval";
import type { FormulaJob } from "./formulaPool";

const compiled: Partial<Record<FormulaKind, { code: string; calculate: Calculate }>> = {};

serveJobs(({ kind, code, input }: FormulaJob) => {
  if (!compiled[kind] || compiled[kind].code !== code) {
    compiled[kind] = { code, calculate: COMPILE[kind](code) };
  }
  return compiled[kind].calculate((INPUT[kind] as (source: unknown) => unknown)(input));
});
