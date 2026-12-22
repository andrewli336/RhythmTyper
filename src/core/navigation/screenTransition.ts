// What moving from one screen to another does, decided only by those two screens
// That way browser Back runs it too, and leaving gameplay can hand the song's position
// to backgroundMusicManager

import { backgroundMusicManager } from '../managers/backgroundMusicManager';
import { audioManager } from '../managers/audioManager';
import { holdLoopManager } from '../managers/holdLoopManager';
import { modsManager } from '../systems/mods/modsSystem';
import settingsManager from '../managers/settingsManager';
import type { MusicMap, MusicSelection } from '../managers/backgroundMusicManager';
import type { Screen } from './navigationStack';

// The App state the transition reads, and its setters (React state setters)
export interface ScreenTransitionContext {
  selectedMap: MusicSelection | null | undefined;
  menuMap: MusicMap | null | undefined;
  setGameSessionId: (update: (prev: number) => number) => void;
  setGameReady: (ready: boolean) => void;
}

export function applyScreenTransition(from: Screen, to: Screen, ctx: ScreenTransitionContext) {
  const { selectedMap, menuMap, setGameSessionId, setGameReady } = ctx;

  if (from === to) return;

  if (to === 'game' || to === 'editor') {
    backgroundMusicManager.stop(true, 300).catch((error) => console.error(error));

    if (to === 'editor') {
      modsManager.clearAllMods();
    }

    // When we come from loading, the loading screen has already set up a fresh session
    if (to === 'game' && from !== 'loading') {
      setGameSessionId(prev => prev + 1);
    }
    return;
  }

  if (to === 'loading') {
    setGameReady(false);

    // The song keeps playing under the loading screen, muffled
    if (backgroundMusicManager.isPlaying()) void backgroundMusicManager.applyMuffle();
    return;
  }

  if (from !== 'game' && from !== 'loading' && from !== 'editor') return;

  // Leaving gameplay, so hand the song over to the menu player at the same position
  if (from === 'game') {
    holdLoopManager.stopAllLoops();

    const currentTime = audioManager.getCurrentTime();
    const currentMap = selectedMap?.map;

    audioManager.stop();

    if (currentMap && !backgroundMusicManager.isUserPaused()) {
      void backgroundMusicManager.playFromTime(currentMap, currentTime, {
        volume: 1.0,
        fadeIn: true,
        // The song this difficulty plays
        difficulty: selectedMap?.difficulty
      });
    }
  }

  if (from === 'game' || from === 'loading') {
    backgroundMusicManager.removeMuffle();

    if (from === 'loading' && to === 'mapSelection') {
      backgroundMusicManager.clearFade();
      if (backgroundMusicManager.getCurrentMap() && !backgroundMusicManager.isUserPaused()) {
        backgroundMusicManager.setVolume(1.0);
      }
    }
  }

  // Not when leaving gameplay, since that already handed the song over above
  if (
    (to === 'menu' || to === 'browse' || to === 'mapSelection') &&
    menuMap &&
    !backgroundMusicManager.isUserPaused() &&
    from !== 'game' &&
    settingsManager.get('audio', 'autoplayMusic')
  ) {
    void backgroundMusicManager.playMap(menuMap, { volume: 0.5, fadeIn: true });
  }
}

// Going forward scrolls to the top
export function applyNavigationScroll() {
  window.scrollTo(0, 0);
  setTimeout(() => window.scrollTo(0, 0), 0);
}
