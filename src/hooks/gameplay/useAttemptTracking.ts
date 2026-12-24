// Counts attempts that never get submitted, like a retry, quit or fail, toward playtime
// Every exit calls the same end, which is safe to call twice: retryHandler on a retry,
// saveScore when the map ends, and unmount, which counts as a quit
// Closing the tab counts as a quit too, and its report is sent in the next session
import { useEffect } from 'react';
import { beginAttempt, endAttempt } from '../../core/systems/gameplay/attemptTracking';
import { attemptQueue } from '../../core/services/attemptReporting';
import { modsManager } from '../../core/systems/mods/modsSystem';
import { copyFlags } from '../../../shared/inputFlags';
import type { EngineRef } from '../../core/systems/gameplay/engineState';
import type { AttemptOutcome } from '../../core/systems/gameplay/attemptTracking';

interface UseAttemptTrackingOptions {
  engineRef: EngineRef;
  // This changes per attempt (the retry count), which means a new attempt is starting
  attempt: number;
  counted: boolean;
  mapsetId: string | undefined;
  difficultyName: string | undefined;
  spanStartSec: number;
  spanEndSec: number;
  showFailMenu: boolean;
}

export function useAttemptTracking({ engineRef, attempt, counted, mapsetId, difficultyName, spanStartSec, spanEndSec, showFailMenu }: UseAttemptTrackingOptions): void {
  useEffect(() => {
    const engine = engineRef.current;
    const current = counted && mapsetId && difficultyName && !modsManager.isModActive('autoplay')
      ? beginAttempt({ mapsetId, difficultyName, spanStartSec, spanEndSec })
      : null;
    engine.state.attempt = current;
    const finish = (outcome: AttemptOutcome) => {
      const report = endAttempt(current, outcome, engine.state.nativePlaybackRate);
      if (!report) return;
      const inputFlags = copyFlags(engine.state.inputFlags);
      if (inputFlags.length) report.inputFlags = inputFlags;
      // flagged reports skip the batch delay
      attemptQueue.enqueue(report, { sendNow: outcome === 'quit' || inputFlags.length > 0 });
    };
    engine.callbacks.endAttempt = finish;
    const onPageHide = () => finish('quit');
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      finish('quit');
      if (engine.callbacks.endAttempt === finish) engine.callbacks.endAttempt = null;
    };
  }, [engineRef, attempt, counted, mapsetId, difficultyName, spanStartSec, spanEndSec]);

  // A failed attempt is reported as failed, whether you retry it afterwards or quit
  useEffect(() => {
    const current = engineRef.current.state.attempt;
    if (showFailMenu && current) current.failed = true;
  }, [engineRef, showFailMenu]);
}
