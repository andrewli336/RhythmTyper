import { useCallback, useMemo } from 'react';
import { audioManager } from "../../../core/managers/audioManager";
import { modsManager } from "../../../core/systems/mods/modsSystem";
import { resolveOD } from "../../../core/systems/gameplay/gameplayConfig";
import { judgeKeyDown, judgeKeyUp, applyKeyDown, applyKeyUp } from "../../../core/systems/gameplay/noteJudgment";
import { releaseHandlers, pressedPhysicalKeys } from "../../../core/systems/gameplay/inputKeys";
import settingsManager from "../../../core/managers/settingsManager";
import type { EngineRef } from '../../../core/systems/gameplay/engineState';
import type { JudgmentFx } from '../../../core/systems/gameplay/judgmentFx';
import type { ODSource } from '../../../core/systems/gameplay/gameplayConfig';
import type { PlaySession } from '../../../core/play/playSession';
import type { JudgeRelease, ReleaseHandlers } from '../../../core/systems/gameplay/inputKeys';

interface UseNoteInputOptions {
  engineRef: EngineRef;
  showPauseMenu: boolean;
  showFailMenu: boolean;
  showScoreScreen: boolean;
  difficulty: ODSource | null | undefined;
  fx: JudgmentFx;
  playSession: PlaySession;
}

interface UseNoteInputResult extends ReleaseHandlers {
  handleNoteKeyDown: (key: string, currentTime: number, drawAt: number) => boolean;
}

// Decides when live input gets judged
// The judging itself is in noteJudgment.ts, which replays share
export function useNoteInput({
  engineRef, showPauseMenu, showFailMenu, showScoreScreen, difficulty, fx, playSession
}: UseNoteInputOptions): UseNoteInputResult {
  // currentTime is the judged time (in seconds), and drawAt is the same press on the visual clock
  const handleNoteKeyDown = useCallback((key: string, currentTime: number, drawAt: number) => {
    // Not before the audio is scheduled (the loading transition), and not in a menu
    if (!audioManager.isPlaying || showPauseMenu || showFailMenu || showScoreScreen) {
      return false;
    }

    // Judge against every miss that's already due at the press's own time, not at the last frame's
    playSession.settleAt({ judgedAt: currentTime });
    const state = engineRef.current.state;
    const result = judgeKeyDown({
      scoringState: state.scoringState,
      manager: state.noteManager,
      key,
      t: currentTime,
      od: resolveOD(difficulty, state.gameplayConfig),
    });
    return applyKeyDown(engineRef, result, { key, t: currentTime, drawAt }, fx, { modsManager });
  }, [engineRef, showPauseMenu, showFailMenu, showScoreScreen, difficulty, fx, playSession]);

  // Judges a release without checking for a menu, since releaseHandlers already does that
  // currentTime is on the release clock, and drawAt is on the visual clock
  const judgeRelease = useCallback<JudgeRelease>((key, currentTime, drawAt, { heldBack, wasHeld }) => {
    // The released key was down until now, so a note that arrived on it since the last frame
    // counts it as held (see judge.settleAt)
    playSession.settleAt({ releasedAt: currentTime, heldBack, releasedKey: wasHeld ? key : null });
    const state = engineRef.current.state;
    // The released key is already out of pressedKeys
    const held = pressedPhysicalKeys(state.pressedKeys, settingsManager.get('keyboard.layout'));
    const result = judgeKeyUp({
      scoringState: state.scoringState,
      manager: state.noteManager,
      isHeld: note => held.has(note.key.toLowerCase()),
      key,
      t: currentTime,
      od: resolveOD(difficulty, state.gameplayConfig),
    });
    return applyKeyUp(engineRef, result, { key, t: currentTime, drawAt }, fx, { modsManager });
  }, [engineRef, difficulty, fx, playSession]);

  const { handleNoteKeyUp, judgeHeldBackRelease } = useMemo(
    () => releaseHandlers({ showPauseMenu, showFailMenu, showScoreScreen }, judgeRelease),
    [showPauseMenu, showFailMenu, showScoreScreen, judgeRelease]
  );

  return { handleNoteKeyDown, handleNoteKeyUp, judgeHeldBackRelease };
}
