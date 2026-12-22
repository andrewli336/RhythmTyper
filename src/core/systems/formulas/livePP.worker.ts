// Runs the live PP formula off the main thread
// Each value is a full calculate() over the notes played so far, about 700ms at 10k notes
// A calc answers with pp null if the formula threw

import { buildPPScoreData, difficultyPrefix } from './ppScoreData';
import { compileFormula } from '../../../../shared/compileFormula';
import * as fallbackPPFormula from './fallbacks/ppFormula';
import type { Judgments } from '../../../../shared/types';
import type { PPFormula } from './formulaRun';
import type { PPParams } from './ppScoreData';

// calculatePP's params, minus what each calc brings
type LivePPParams = Omit<PPParams, 'accuracy' | 'judgments' | 'metadata'>;

type LivePPRequest =
  | { type: 'init'; code: string | null; params: LivePPParams }
  | { type: 'calc'; noteCutoff: number; sectionCutoff: number; duration: number; accuracy: number; judgments: Partial<Judgments> };

export interface LivePPReply {
  pp: number | null;
  ms: number;
}

// The client's tsconfig has the DOM lib, not WebWorker, so this types the worker scope we read
interface LivePPWorkerScope {
  onmessage: ((event: MessageEvent<LivePPRequest>) => void) | null;
  postMessage(message: LivePPReply): void;
}
const scope = self as unknown as LivePPWorkerScope;

let formula: PPFormula | null = null;
let params: LivePPParams | null = null;

scope.onmessage = ({ data }) => {
  if (data.type === 'init') {
    params = data.params;
    try {
      formula = data.code ? compileFormula<PPFormula['calculate']>(data.code, 'PP') : fallbackPPFormula;
    } catch (error) {
      console.error(error);
      formula = fallbackPPFormula;
    }
    return;
  }

  if (data.type === 'calc' && formula && params) {
    const t0 = performance.now();
    let pp: number | null = null;
    try {
      const scoreData = buildPPScoreData({
        ...params,
        difficulty: difficultyPrefix(params.difficulty, data.noteCutoff, data.sectionCutoff),
        metadata: { duration: data.duration },
        accuracy: data.accuracy,
        judgments: data.judgments,
      });
      // Nothing played yet, and an empty map's formula value isn't a real pp
      pp = scoreData.notes.length || scoreData.typingSections.length
        ? formula.calculate(scoreData)
        : 0;
      if (!Number.isFinite(pp)) pp = null;
    } catch (error) {
      console.error(error);
    }
    scope.postMessage({ pp, ms: performance.now() - t0 });
  }
};
