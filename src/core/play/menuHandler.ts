import { audioManager } from '../managers/audioManager';
import { markGameplayAudioHandoff } from '../managers/audio/gameplayAudioHandoff';
import { playSoundWithSkin, type SkinAudioSource } from '../managers/skinAudio';
import { resetRun } from './resetRun';
import type { EngineRef } from '../systems/gameplay/engineState';
import type { SendRunEvent } from './runPhase';

// The session's onQuit decides where we go
export function handleBackToMenu({
  playSound = true, skinContext, engineRef, selectedMap, testMode, send,
  setScoreScreenAnimation, setFailAnimation, onQuit
}: {
  playSound?: boolean;
  skinContext: SkinAudioSource | null;
  engineRef: EngineRef;
  selectedMap: Parameters<typeof markGameplayAudioHandoff>[0];
  testMode: boolean;
  send: SendRunEvent;
  setScoreScreenAnimation: (value: number) => void;
  setFailAnimation: (value: number) => void;
  onQuit?: (() => void) | null;
}): void {
  if (playSound) {
    playSoundWithSkin('buttonsound', skinContext);
  }

  // In test mode, don't destroy the audio source the editor needs
  if (!testMode) {
    // Stop, never play: screenTransition hands the song to the menu player, and a play() here
    // could start after the transition's stop, under the menu music
    audioManager.stop();

    audioManager.setTimeUpdateCallback(null);

    markGameplayAudioHandoff(selectedMap);
  } else {
    audioManager.pause();

    // Keep the time callback, TestPlayContainer restores it
  }

  send('quit');
  engineRef.current.callbacks?.endAttempt?.('quit');
  resetRun(engineRef.current);
  setScoreScreenAnimation(0);
  setFailAnimation(0);

  if (onQuit) {
    onQuit();
  }
}
