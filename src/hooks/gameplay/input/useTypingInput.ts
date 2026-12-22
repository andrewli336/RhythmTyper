import { useCallback } from 'react';
import { audioManager } from "../../../core/managers/audioManager";
import { typeIntoSection } from "../../../core/systems/gameplay/typingInput";
import { modsManager } from "../../../core/systems/mods/modsSystem";
import type { EngineRef } from '../../../core/systems/gameplay/engineState';
import type { JudgmentFx } from '../../../core/systems/gameplay/judgmentFx';
import type { PlaySession } from '../../../core/play/playSession';

interface UseTypingInputOptions {
  engineRef: EngineRef;
  showPauseMenu: boolean;
  showFailMenu: boolean;
  showScoreScreen: boolean;
  fx: JudgmentFx;
  playSession: PlaySession;
}

// Returns whether the input was handled
type HandleTypingInput = (typedChar: string, judgedAt: number) => boolean;

export function useTypingInput({
  engineRef, showPauseMenu, showFailMenu, showScoreScreen, fx, playSession
}: UseTypingInputOptions): HandleTypingInput {
  // judgedAt is when the key went down, on the judgment clock in seconds
  // It's the same whole-millisecond value the replay records, so a play and its replay
  // get the same WPM
  const handleTypingInput = useCallback((typedChar: string, judgedAt: number) => {
    // Also blocked on the score screen, so people can't farm score
    if (showPauseMenu || showFailMenu || showScoreScreen) return false;

    // Settle everything a frame at the keystroke's time would, like due misses or a section
    // opening or closing
    // Otherwise a key typed right at the start of a section misses it in live play
    playSession.settleAt({ judgedAt });
    playSession.typeAt({ judgedAt });

    return typeIntoSection(engineRef, typedChar, {
      now: judgedAt,
      // In live play, the audio rate is the play's rate
      rate: audioManager.getPlaybackRate(),
      // In touchscreen mode, ignore wrong inputs instead of making you delete them
      ignoreIncorrect: !!engineRef.current.state.gameplayConfig?.touchscreenInput,
      fx,
      modsManager,
    });
  }, [engineRef, showPauseMenu, showFailMenu, showScoreScreen, fx, playSession]);

  return handleTypingInput;
}
