import GameplayRenderer from '../features/gameplay/GameplayRenderer';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { createSoloSession, createMultiplayerSession } from '../../core/services/gameplaySession';
import { createGameplayConfig } from '../../core/play/liveGameplayConfig';
import { submitScore } from '../../core/services/scoreSubmissionService';
import { desktop } from '../../core/services/desktop';
import { sortMods } from '../../core/systems/mods/modUtils';
import { getAllScoresForMap } from '../../core/systems/database/localDatabase';
import { localBoardRows } from '../features/gameplay/retryBoard';
import type { GameplaySelection } from '../features/gameplay/GameplayRenderer';
import type { OnGameEnd } from '../../hooks/gameplay/useScoreSubmission';
import type { NavigateTo } from '../../hooks/navigation/useNavigation';
import type { NavigationParams } from '../../core/navigation/navigationStack';
import type { SessionUser } from '../../core/services/auth';
import type { GameAssets } from '../../core/systems/maps/assetPreloader';
import type { ReplayData } from '../../core/navigation/startReplay';
import type { RecordedModSettings } from '../../core/systems/gameplay/gameplayConfig';

// App's selectedMap as a play reads it, plus a multiplayer round's values and seed
export interface GameScreenSelection extends GameplaySelection {
  modSettings?: RecordedModSettings | null;
  placementSeed?: number | null;
}

interface GameScreenProps {
  onNavigate: NavigateTo;
  selectedMap: GameScreenSelection | null;
  loadedAssets: GameAssets | null;
  user: SessionUser | null;
  replayData: ReplayData | null;
  navigationData: NavigationParams | null;
  onReady: () => void;
  multiplayerRoomCode: string | null;
}

function GameScreen({ onNavigate, selectedMap, loadedAssets, user, replayData, navigationData, onReady, multiplayerRoomCode }: GameScreenProps) {
  // Once per mount, since App passes a new onReady every render
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  useEffect(() => {
    const timer = setTimeout(() => onReadyRef.current(), 50);  // Gives GameplayRenderer time to mount
    return () => clearTimeout(timer);
  }, []);

  // The session policy must stay the same object while mounted, because hooks key effects on it
  // Values that change go through refs instead
  const onNavigateRef = useRef(onNavigate);
  onNavigateRef.current = onNavigate;
  const navigationDataRef = useRef(navigationData);
  navigationDataRef.current = navigationData;
  const session = useMemo(() => {
    const onQuit = () => onNavigateRef.current('mapSelection', navigationDataRef.current);
    return multiplayerRoomCode
      ? createMultiplayerSession({
          roomCode: multiplayerRoomCode,
          user,
          getOnNavigate: () => onNavigateRef.current,
          onQuit,
        })
      : createSoloSession({ user, onQuit });
    // A new session only for a different player, since auth refreshes replace the user object
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multiplayerRoomCode, user?.uid]);

  // A replay's mods and values, otherwise the mods menu's
  // A multiplayer round adds its own values and seed
  const config = useMemo(
    () => createGameplayConfig({
      replayMetadata: replayData?.metadata ?? null,
      values: selectedMap?.modSettings ?? null,
      placementSeed: selectedMap?.placementSeed ?? null,
    }),
    // Fixed for the run, because the mods a play started with are the ones it records
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []);

  // The desktop app's Discord status while playing, like "Hard [NCNF]"
  // The next screen sets its own (useDiscordStatus)
  const songName = selectedMap?.map.songName;
  const artistName = selectedMap?.map.artistName;
  const difficultyName = selectedMap?.difficulty.name;
  useEffect(() => {
    if (!desktop || !songName) return;
    const mods = sortMods(config.mods.map(mod => (typeof mod === 'string' ? mod : mod.shortName ?? mod.id ?? '')));
    let state = (difficultyName ?? '') + (mods.length ? ` [${mods.join('')}]` : '');
    if (replayData) state = `Watching a replay of ${state}`;
    else if (multiplayerRoomCode) state = `${state} · Multiplayer`;
    desktop.setActivity({ details: artistName ? `${artistName} - ${songName}` : songName, state });
  }, [songName, artistName, difficultyName, replayData, multiplayerRoomCode, config]);

  // Gameplay gives us a ScoreResult, and submitting it is our job
  // That means the local save, the cache and the API
  const onGameEnd = useCallback<OnGameEnd>(
    (args) => submitScore({ ...args, selectedMap: selectedMap!, user }),
    [selectedMap, user]
  );

  // What the in-game board re-reads after a save: song select's local board query
  const reloadBoard = useCallback(async () => {
    const query = selectedMap?.boardQuery;
    if (!selectedMap || query?.mode !== 'local') return null;
    const mapsetId = selectedMap.map?.mapsetId || selectedMap.map?.id || 'unknown';
    const difficultyName = selectedMap.difficulty?.name || 'default';
    return localBoardRows(await getAllScoresForMap(mapsetId, difficultyName, 1000), query);
  }, [selectedMap]);

  if (!loadedAssets || !selectedMap) {
    return null;
  }

  return (
    <GameplayRenderer
      key={`${selectedMap.map?.mapsetId}-${selectedMap.difficulty?.id || selectedMap.difficulty?.name}`}
      selectedMap={selectedMap}
      loadedAssets={loadedAssets}
      replayData={replayData}
      session={session}
      config={config}
      onGameEnd={onGameEnd}
      reloadBoard={reloadBoard}
    />
  );
}

export default GameScreen;
