import { useEffect } from 'react';
import type { NavigationParams, Screen } from '../../core/navigation/navigationStack';

// Keeps the room code in step with navigation, clearing it back on the menu
export function useMultiplayerRoomCodeSync(
  navigationData: NavigationParams | null,
  currentScreen: Screen,
  setMultiplayerRoomCode: (code: string | null) => void,
): void {
  useEffect(() => {
    const code = navigationData?.multiplayerRoomCode || navigationData?.roomCode;
    if (code) setMultiplayerRoomCode(code);
  }, [navigationData, setMultiplayerRoomCode]);

  useEffect(() => {
    // Not on the lobby, since browsing the lobby keeps the code
    if (currentScreen === 'menu') setMultiplayerRoomCode(null);
  }, [currentScreen, setMultiplayerRoomCode]);
}
