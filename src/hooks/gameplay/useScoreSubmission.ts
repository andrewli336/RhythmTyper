// Builds the ScoreResult when the run ends, shows the PP, and hands it to onGameEnd when allowed
// Nothing on the saving path may wait for the PP (see buildScoreResult.ts)

import { useCallback, useRef } from 'react';
import { modsManager } from '../../core/systems/mods/modsSystem';
import { buildScoreResult } from '../../core/play/buildScoreResult';
import type { EngineRef } from '../../core/systems/gameplay/engineState';
import type { GameplaySession } from '../../core/services/gameplaySession';
import type { ScoreResult } from '../../core/play/buildScoreResult';
import type { MapNote, MapTypingSection } from '../../types/notes';
import type { UseGameplayFlowResult } from './useGameplayFlow';

// The boundary a finished play gets handed across (GameScreen's submitScore)
export type OnGameEnd = (args: {
  scoreResult: ScoreResult;
  isMounted: () => boolean;
  events: { onSubmissionStarted?: () => void };
}) => Promise<{ saved: boolean } | null | undefined> | { saved: boolean } | null | undefined;

interface UseScoreSubmissionOptions {
  engineRef: EngineRef;
  flow: Pick<UseGameplayFlowResult, 'setServerPP' | 'setPPSubmissionStarted'>;
  // The retry count, so there's one submission per attempt
  attempt: number;
  isReplayMode: boolean;
  difficulty: Parameters<typeof buildScoreResult>[0]['difficulty'];
  notes: MapNote[];
  typingSections: MapTypingSection[];
  getElapsedTime: () => number;
  testMode: boolean;
  selectedMap: unknown;
  onGameEnd: OnGameEnd | null | undefined;
  activeSession: GameplaySession;
}

export function useScoreSubmission({
  engineRef, flow, attempt, isReplayMode, difficulty, notes, typingSections,
  getElapsedTime, testMode, selectedMap, onGameEnd, activeSession
}: UseScoreSubmissionOptions): { saveScore: () => Promise<void> } {
  // A late PP from a retried attempt shouldn't land on the new score screen, so only the
  // newest attempt writes serverPP
  const ppGenerationRef = useRef(0);

  // Repeat calls are caught by the attempt the run owns, so nothing has to clear a flag
  // and no stale ref gets read partway through a batch
  const submittedAttemptRef = useRef<number | null>(null);

  const { setServerPP, setPPSubmissionStarted } = flow;
  const saveScore = useCallback(async () => {
    if (isReplayMode || submittedAttemptRef.current === attempt) return;
    // Claimed up front, so two calls for the same attempt can't both submit
    submittedAttemptRef.current = attempt;

    // Claimed before the try so the catch below can check it too
    const ppGeneration = ++ppGenerationRef.current;
    const isCurrentAttempt = () => ppGenerationRef.current === ppGeneration;

    try {
      const scoreResult = buildScoreResult({
        engineRef,
        modsManager,
        difficulty,
        notes,
        typingSections,
        elapsedTime: getElapsedTime()
      });

      // Nothing below waits for the PP, so a stuck formula fetch can't hold up the save, the
      // broadcast or the POST
      // The server works the PP out again anyway
      scoreResult.pp.promise!
        .then(pp => { if (isCurrentAttempt()) setServerPP(pp.display); })
        .catch(error => {
          // pp.promise is built so it doesn't reject, but if that ever changes, the score screen
          // still has to reach a final state instead of staying on "Calculating..."
          console.error(error);
          if (isCurrentAttempt()) setServerPP(-1);
        });

      // Autoplay and editor test runs are never saved, but a play with unranked mods is
      // The server keeps those off every board
      if (scoreResult.autoplay || testMode || !selectedMap) return;
      // The submission records this attempt's playtime itself, so useAttemptTracking shouldn't
      // also report it as unfinished
      engineRef.current.callbacks?.endAttempt?.('completed');

      // Sends the result to the multiplayer room, after the autoplay and test mode checks
      activeSession.submitResult?.(scoreResult);

      if (!onGameEnd) return;
      // The only record of a dropped finished play, since nothing retries it and the server
      // never hears of it
      const outcome = await onGameEnd({
        scoreResult,
        isMounted: () => engineRef.current.flags.isMounted,
        events: {
          onSubmissionStarted: () => setPPSubmissionStarted(true)
        }
      });

      if (!outcome?.saved) {
        console.error(new Error(`Score submission did not land (attempt ${attempt})`));
      }
    } catch (error) {
      // Only setServerPP moves the score screen off "Calculating...", so an error sets -1,
      // which shows "PP Failed"
      // It's guarded so it never replaces a PP the promise already showed
      if (isCurrentAttempt()) {
        setServerPP(-1);
      }
      console.error(error);
    }
  }, [
    engineRef, setServerPP, setPPSubmissionStarted, attempt, isReplayMode, difficulty, notes,
    typingSections, getElapsedTime, testMode, selectedMap, onGameEnd, activeSession,
  ]);

  return { saveScore };
}
