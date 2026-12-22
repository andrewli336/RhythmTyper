// Hands the gameplay audio over to song select when the player quits mid-song,
// so the music keeps playing without a break

import type { MusicSelection } from '../backgroundMusicManager';

// The selection gameplay was started from
type HandoffMap = MusicSelection | null | undefined;

let active = false;
let map: HandoffMap = null;

export function markGameplayAudioHandoff(selectedMap: HandoffMap) {
  active = true;
  map = selectedMap;
}

export function consumeGameplayAudioHandoff(): { active: boolean; map: HandoffMap } {
  const result = { active, map };
  active = false;
  map = null;
  return result;
}

// Gameplay checks this when it unmounts so it knows not to stop the audio
export function isGameplayAudioHandoffActive() {
  return active;
}
