// How a run ends (failing or reaching the end), called from PlaySession's frame, not a React commit
import { audioManager } from '../managers/audioManager';
import { playSoundWithSkin, type SkinAudioSource } from '../managers/skinAudio';
import { holdLoopManager } from '../managers/holdLoopManager';
import { animateValue } from '../../lib/utils/ui/animateValue';
import type { Engine, EngineTime } from '../systems/gameplay/engineState';
import type { SendRunEvent } from './runPhase';
import type { StateSetter, VideoRef } from './pauseHandlers';

// The fail sequence, with the fail menu after 1s (a retry cancels it via `timers.failMenuTimeoutId`)
export function failRun({ engine, send, skinContext, setGameState, videoRef, setVideoPlaying, setFailAnimation }: {
  engine: Engine;
  send: SendRunEvent;
  skinContext: SkinAudioSource | null;
  setGameState: StateSetter<EngineTime>;
  videoRef: VideoRef;
  setVideoPlaying: (playing: boolean) => void;
  setFailAnimation: (value: number) => void;
}): void {
  if (!send('fail')) return;
  engine.callbacks?.endAttempt?.('failed');
  playSoundWithSkin('failsound', skinContext);
  holdLoopManager.stopAllLoops();
  // Paused straight away, so nothing gets timed after the fail
  setGameState(prev => ({ ...prev, isPaused: true }));
  audioManager.pause();
  if (videoRef.current) {
    videoRef.current.pause();
    setVideoPlaying(false);
  }

  engine.timers.failMenuTimeoutId = setTimeout(() => {
    engine.timers.failMenuTimeoutId = null;
    if (!send('failMenu')) return;
    animateValue({
      duration: 500,
      onStep: setFailAnimation,
      shouldStop: () => engine.phase !== 'failed',
    });
  }, 1000);
}

const judgedCount = (engine: Engine): number =>
  Object.values(engine.state.scoringState.judgmentCounts).reduce((sum, count) => sum + count, 0);

// The score screen shows at once, and the score saves once the last judgments are in
// It waits at most 10 × 50ms, and the wait only decides WHEN to save, never whether
// So even if the judgments never arrive, the play still saves
export function endRun({ engine, send, expectedTotalJudgments, saveScore, testMode, skinContext }: {
  engine: Engine;
  send: SendRunEvent;
  expectedTotalJudgments: number;
  saveScore: () => Promise<void>;
  testMode: boolean;
  skinContext: SkinAudioSource | null;
}): void {
  if (!send('finish')) return;
  let committed = false;
  const commit = () => {
    if (committed) return;
    committed = true;
    void saveScore(); // Not awaited, since the score screen doesn't wait for it
  };
  let tries = 0;
  const trySave = () => {
    let judged: number;
    try {
      judged = judgedCount(engine);
    } catch (error) {
      console.error(error);
      commit();
      return;
    }
    if (judged >= expectedTotalJudgments || tries >= 10) commit();
    else { tries++; setTimeout(trySave, 50); }
  };
  trySave();

  // Before the score screen's animation starts
  engine.state.pressedKeys.clear();
  holdLoopManager.stopAllLoops();
  if (!testMode) playSoundWithSkin('applause', skinContext);
  else audioManager.pause();
}
