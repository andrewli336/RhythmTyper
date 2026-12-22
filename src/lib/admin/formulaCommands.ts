// Admin formula commands (inspect, switch and recalc pp and star rating), see adminDebug.ts

import { adminRequest, adminPost, bareVersion, logJobStarted } from './adminCommon';

type FormulaType = 'pp' | 'starRating';

interface FormulaVersions {
  pp: string;
  starRating: string;
}

// A job the server started, and the version it switched to
interface JobStarted {
  jobId: string;
  version?: string;
}

async function checkCurrentFormulas(): Promise<FormulaVersions> {
  const data = await adminRequest<Partial<Record<FormulaType, { version?: string } | null>>>('/v2/formulas/current');
  const versions: FormulaVersions = { pp: data.pp?.version || 'unknown', starRating: data.starRating?.version || 'unknown' };
  console.log(`pp v${versions.pp}, stars v${versions.starRating}`);
  return versions;
}

async function listAllFormulas(): Promise<{ current: unknown; formulas: unknown[] }> {
  const data = await adminRequest<{ current: unknown; formulas: unknown[] }>('/admin/listFormulas');
  console.log('Active:', data.current);
  console.table(data.formulas);
  return data;
}

async function createFormulaTemplate(type = 'pp', version = '7.0.0', name: string | null = null): Promise<string> {
  if (!['pp', 'starRating'].includes(type)) throw new Error('Type must be either "pp" or "starRating"');
  const v = bareVersion(version);
  const code = `function calculate(scoreData) {
  const accuracy = (scoreData.accuracy || 0) / 100;
  const noteCount = scoreData.noteCount || 100;
  const duration = scoreData.duration || 60;
  const od = scoreData.overallDifficulty;
  const notes = scoreData.notes || [];

  // Your calculation logic here
  const basePP = 100;

  return Math.round(basePP * accuracy);
}`;
  const { formulaId } = await adminPost<{ formulaId: string }>('/admin/updateFormula', {
    type, version: v, code, description: name || `Formula template for ${type} v${v}`
  });
  console.log(`Created ${formulaId}, activate it with adminDebug.set${type === 'pp' ? 'PP' : 'Star'}FormulaAndRecalculate("${v}")`);
  return formulaId;
}

// The server switches the version inside the job, while it holds the recalc lock
async function switchAndRecalculate(path: string, label: string, version: string): Promise<JobStarted> {
  const result = await adminPost<JobStarted>(path, { version });
  logJobStarted(`${label} on v${result.version}`, result.jobId);
  return result;
}

const setStarFormulaAndRecalculate = (version = 'v2.0.0') =>
  switchAndRecalculate('/admin/setStarFormulaAndRecalculate', 'Star recalculation', version);

const setPPFormulaAndRecalculate = (version = 'v2.0.0') =>
  switchAndRecalculate('/admin/setPPFormulaAndRecalculate', 'PP recalculation', version);

async function startJob(path: string, label: string): Promise<JobStarted> {
  const result = await adminPost<JobStarted>(path);
  logJobStarted(label, result.jobId);
  return result;
}

// Recalculates every score's pp on the current formula, for pp rules that live outside it,
// such as a failed No Fail play getting 0pp
// To switch formulas, use setPPFormulaAndRecalculate
const recalculatePP = () => startJob('/admin/recalculatePP', 'PP recalculation');

// Recomputes every score's accuracy and grade from its counts, then
// pp, totals and ranks, using the deployed server's ACCURACY_WEIGHTS
const recalculateAccuracy = () => startJob('/admin/recalculateAccuracy', 'Accuracy + PP recalculation');

async function setFormulasAndRecalculate(
  ppVersion = 'v2.0.0', starVersion = 'v2.0.0',
): Promise<{ success: true; ppVersion: string; starVersion: string }> {
  const pp = bareVersion(ppVersion);
  const starRating = bareVersion(starVersion);
  await adminPost<unknown>('/admin/setFormulaVersions', { pp, starRating });
  await adminPost<unknown>('/clearCache');

  // One job, stars then pp, since two jobs can't both hold the recalc lock
  const { jobId } = await adminPost<JobStarted>('/admin/recalculateStarRatings', { thenPP: true });
  logJobStarted(`Star + pp recalc on pp v${pp}, stars v${starRating}`, jobId);
  return { success: true, ppVersion: pp, starVersion: starRating };
}

export {
  checkCurrentFormulas, listAllFormulas,
  createFormulaTemplate, setStarFormulaAndRecalculate, setPPFormulaAndRecalculate,
  setFormulasAndRecalculate, recalculateAccuracy, recalculatePP
};
