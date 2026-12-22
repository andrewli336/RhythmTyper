// The sounds the judging code asks for through its `fx` object
// The server's re-judge passes functions that do nothing instead
// So a new sound goes here, never as an audio import in the judging code

import hitsoundManager from '../managers/hitsoundManager';
import { holdLoopManager } from '../managers/holdLoopManager';
import { playSoundWithSkin, type SkinAudioSource } from '../managers/skinAudio';
import { createDefaultHoldHitsound } from '../../constants/hitsoundConstants';
import { onTimeHitsoundsActive } from '../systems/audio/onTimeHitsounds';
import { holdLoopKey } from '../systems/notes/noteUtils';
import type { AudioFx, TypingSoundName } from '../systems/gameplay/judgmentFx';
import type { MapNote } from '../../types/notes';

// With on-time hitsounds, the loop gets scheduled on the song clock instead
function startHoldLoop(note: MapNote): void {
  if (!hitsoundManager.audioContext) return;
  if (onTimeHitsoundsActive()) return;
  const loopData = hitsoundManager.playHoldNoteLoop(
    note.hitsound || createDefaultHoldHitsound(),
    hitsoundManager.audioContext.currentTime
  );
  if (loopData) holdLoopManager.startLoop(holdLoopKey(note), loopData);
}

export function createGameplayAudioFx(skinContext: SkinAudioSource | null): Required<AudioFx> {
  return {
    startHoldLoop,
    stopHoldLoop: (note: MapNote) => holdLoopManager.stopLoop(holdLoopKey(note)),
    // A block hold moved over to another of its keys: the same sound, under the new key
    moveHoldLoop: (from: MapNote, to: MapNote) => holdLoopManager.moveLoop(holdLoopKey(from), holdLoopKey(to)),
    // Once nothing's held, there shouldn't be any hold sound left playing
    stopAllHoldLoops: () => holdLoopManager.stopAllLoops(),
    comboBreak: () => playSoundWithSkin('combobreak', skinContext),
    // 'typesound' (a correct character) | 'correctsound' (a section done well)
    typingSound: (name: TypingSoundName) => playSoundWithSkin(name, skinContext),
    // A press that a burst note counts (a skin can have its own 'burstsound')
    burstSound: () => playSoundWithSkin('burstsound', skinContext),
  };
}
