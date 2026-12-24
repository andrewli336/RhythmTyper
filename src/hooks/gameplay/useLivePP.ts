// Live PP, where each value is a full calculate() that takes about 700ms at 10k notes
// So it runs in a worker, with one request at a time, and waits longer between requests
// How much has been played comes from the judgments, never the clock
// The final judgment skips the wait so the last value matches the score screen

// Inlined, for the same reason as formulaWorkerClient's
import LivePPWorker from '../../core/systems/formulas/livePP.worker?worker&inline';
import { useEffect, useRef } from 'react';
import { getPPFormulaSource } from '../../core/systems/formulas/calculator';
import { earnsNoPP, resolvePPInputs } from '../../core/systems/formulas/ppInputs';
import { modsManager } from '../../core/systems/mods/modsSystem';
import type { RefObject } from 'react';
import type { EngineRef } from '../../core/systems/gameplay/engineState';
import type { LivePPReply } from '../../core/systems/formulas/livePP.worker';
import type { MapNote, MapTypingSection } from '../../types/notes';

interface UseLivePPOptions {
  enabled: boolean;
  difficulty: Parameters<typeof resolvePPInputs>[0]['difficulty'];
  notes: MapNote[] | null | undefined;
  typingSections: MapTypingSection[] | null | undefined;
  engineRef: EngineRef;
  expectedTotalJudgments: number;
  getElapsedTime: (() => number) | null | undefined;
}

const TICK_MS = 100;
const MIN_INTERVAL_MS = 250;
const COST_FACTOR = 4;

const countJudgments = (counts: Partial<Record<string, number>>) => {
  let total = 0;
  for (const key in counts) total += counts[key] || 0;
  return total;
};

export function useLivePP({ enabled, difficulty, notes, typingSections, engineRef, expectedTotalJudgments, getElapsedTime }: UseLivePPOptions): RefObject<{ value: number | null }> {
  const livePPRef = useRef<{ value: number | null }>({ value: null });

  useEffect(() => {
    // The value is copied into engine state for window.getGameState()
    const publish = (value: number | null) => {
      livePPRef.current.value = value;
      engineRef.current.state.livePP = value;
    };
    // Cleared when a run starts, not when it stops, because the final value has to outlast
    // the HUD for getGameState()
    if (!enabled || !notes?.length || !getElapsedTime) return;
    livePPRef.current = { value: null };
    engineRef.current.state.livePP = null;

    let cancelled = false;
    let worker: Worker | null = null;
    let interval: ReturnType<typeof setInterval> | undefined;

    // Worked out exactly the same way the score screen does it
    const params = resolvePPInputs({
      modsManager, difficulty, notes, typingSections, config: engineRef.current.state.gameplayConfig,
    });

    getPPFormulaSource().then(({ code }) => {
      if (cancelled) return;
      worker = new LivePPWorker();
      worker.postMessage({ type: 'init', code, params: { difficulty: params.difficulty, mods: params.mods, rate: params.rate, fixedOD: params.fixedOD } });

      let inFlight = false;
      let lastJudged = -1;
      let nextAllowed = 0;
      // The latest object time any judgment has recorded, scanned bit by bit
      let historySeen = 0;
      let maxJudgedTime = -Infinity;

      const send = () => {
        const { accuracy, judgmentCounts, judgmentHistory } = engineRef.current.state.scoringState;
        if (judgmentHistory.length < historySeen) {
          // A retry started a new history
          historySeen = 0;
          maxJudgedTime = -Infinity;
        }
        for (; historySeen < judgmentHistory.length; historySeen++) {
          maxJudgedTime = Math.max(maxJudgedTime, judgmentHistory[historySeen].time);
        }
        lastJudged = countJudgments(judgmentCounts);
        inFlight = true;

        // The duration, the same way buildScoreResult passes it
        worker!.postMessage({
          type: 'calc',
          noteCutoff: maxJudgedTime,
          sectionCutoff: maxJudgedTime,
          duration: getElapsedTime!(),
          accuracy,
          judgments: { ...judgmentCounts },
        });
      };

      const isFinal = (judged: number) => expectedTotalJudgments > 0 && judged >= expectedTotalJudgments;

      worker.onmessage = ({ data }: MessageEvent<LivePPReply>) => {
        inFlight = false;
        if (data.pp !== null) publish(data.pp);
        nextAllowed = performance.now() + Math.max(MIN_INTERVAL_MS, data.ms * COST_FACTOR);
        // The final judgment landed while this one was computing, so don't wait
        const judged = countJudgments(engineRef.current.state.scoringState.judgmentCounts);
        if (judged !== lastJudged && isFinal(judged)) send();
      };
      worker.onerror = (error) => {
        console.error(error);
        clearInterval(interval);
      };

      interval = setInterval(() => {
        if (inFlight) return;
        const { state } = engineRef.current;
        if (earnsNoPP({ modsManager, everFailed: state.everFailed })) {
          publish(0);
          return;
        }
        const judged = countJudgments(state.scoringState.judgmentCounts);
        if (judged === lastJudged) return;
        if (performance.now() < nextAllowed && !isFinal(judged)) return;
        send();
      }, TICK_MS);
    }).catch(error => console.error(error));

    return () => {
      cancelled = true;
      clearInterval(interval);
      worker?.terminate();
    };
  }, [enabled, difficulty, notes, typingSections, engineRef, expectedTotalJudgments, getElapsedTime]);

  return livePPRef;
}
