import { useEffect } from 'react';
import { desktop } from '../../core/services/desktop';
import type { Screen } from '../../core/navigation/navigationStack';

// What the desktop app's Discord status says on each screen
// Gameplay is left out: GameScreen shows the song and difficulty instead
const SCREEN_STATUS: Record<Exclude<Screen, 'game'>, string> = {
  menu: 'Main Menu',
  browse: 'Browse',
  mapSelection: 'Song Select',
  mapInfo: 'Map Info',
  loading: 'Loading',
  editor: 'Editor',
  profile: 'Profile',
  scoreDetails: 'Score',
  leaderboards: 'Rankings',
  multiplayerLobby: 'Multiplayer',
  multiplayerRoom: 'Multiplayer Room',
};

export function useDiscordStatus(currentScreen: Screen): void {
  useEffect(() => {
    if (!desktop || currentScreen === 'game') return;
    desktop.setActivity({ details: SCREEN_STATUS[currentScreen], state: '' });
  }, [currentScreen]);
}
