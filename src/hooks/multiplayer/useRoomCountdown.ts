// The round's countdown, timed from performance.now() once at the start
// At zero, ready players who have the map start the game and everyone else watches the results
import { useState, useEffect, useRef } from 'react';
import { multiplayerService } from '../../core/services/multiplayerService';
import { countdownDeadline, secondsLeft, canCancelCountdown, roundEntry } from '../../core/services/multiplayerCountdown';
import { mapLoader } from '../../core/systems/maps/mapLoader';
import { modsManager } from '../../core/systems/mods/modsSystem';
import { backgroundMusicManager } from '../../core/managers/backgroundMusicManager';
import type { Room, RoomCountdown, RoomStatus } from '../../core/services/multiplayer/roomData';
import type { ModSettings } from '../../core/systems/gameplay/gameplayConfig';
import type { DifficultyMeta, LibraryMap } from '../../core/systems/maps/mapParts';
import type { NavigationParams, Screen } from '../../core/navigation/navigationStack';
import type { RoomListPlayer } from './useMultiplayerRoom';

// What a ready player is sent into the round with
export interface RoomRoundSelection {
  map: LibraryMap;
  difficulty: DifficultyMeta;
  activeMods: ReturnType<typeof modsManager.getActiveMods>;
  scoreMultiplier: number;
  modSettings: ModSettings | null;
  placementSeed: number | null;
}

interface UseRoomCountdownOptions {
  status: RoomStatus | null;
  countdown: RoomCountdown | null;
  room: Room | null;
  roomCode: string;
  players: RoomListPlayer[];
  isHost: boolean;
  cancelCountdown: () => Promise<void>;
  onNavigate: (screen: Screen, params?: NavigationParams) => void;
  onSelectMap: (selection: RoomRoundSelection) => void;
  initialShowResults?: boolean;
  setShowResults: (show: boolean) => void;
  setResultsScrollOffset: (offset: number) => void;
}

interface CountdownAnchor {
  gameStartAt: number;
  deadline: number;
}

export function useRoomCountdown({
  status, countdown, room, roomCode, players, isHost, cancelCountdown,
  onNavigate, onSelectMap, initialShowResults,
  setShowResults, setResultsScrollOffset,
}: UseRoomCountdownOptions): number | null {
  const [countdownSeconds, setCountdownSeconds] = useState<number | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Anchored once on arrival, because the effect below re-runs on every player change
  const countdownAnchorRef = useRef<CountdownAnchor | null>(null);
  const hasNavigatedToGame = useRef(initialShowResults || false);
  const playersRef = useRef(players);
  playersRef.current = players;

  useEffect(() => {
    if (status !== 'countdown' || !countdown?.gameStartAt) {
      countdownAnchorRef.current = null;
      setCountdownSeconds(null);
      if (countdownIntervalRef.current) {
        clearInterval(countdownIntervalRef.current);
        countdownIntervalRef.current = null;
      }
      return;
    }

    if (countdownAnchorRef.current?.gameStartAt !== countdown.gameStartAt) {
      countdownAnchorRef.current = {
        gameStartAt: countdown.gameStartAt,
        deadline: countdownDeadline(countdown.gameStartAt, multiplayerService.getServerTime(), performance.now()),
      };
    }
    const { deadline, gameStartAt } = countdownAnchorRef.current;

    const updateCountdown = () => {
      const remaining = secondsLeft(deadline, performance.now());

      if (remaining <= 0) {
        setCountdownSeconds(0);
        clearInterval(countdownIntervalRef.current!);
        countdownIntervalRef.current = null;

        if (!hasNavigatedToGame.current && room?.map) {
          hasNavigatedToGame.current = true;
          const me = playersRef.current.find(p => p.isCurrentUser);
          const map = me?.ready ? mapLoader.getMap(room.map.mapsetId) : null;
          const entry = roundEntry(!!me?.ready, !!map);

          if (entry === 'missingMap') {
            // Unready, so the room doesn't count them as playing this round or the next
            multiplayerService.setReady(false).catch(err => console.warn(err));
          }

          if (entry === 'play' && map && me) {
            // Defaults come from the room's map, and freeplay or freemod override them when on
            let diffName = room.map.difficultyName;
            let modsToApply = room.map.mods;
            // The Custom Rate and Custom OD values: the host's for the room's mods, or the player's
            // own under freemod
            let modValues = room.map.modSettings ?? null;

            const playerData = room.players![me.uid];
            if (room.settings?.freeplay && playerData?.freeplay) {
              diffName = playerData.freeplay.difficultyName;
            }
            if (room.settings?.freemod && playerData?.freemod) {
              modsToApply = playerData.freemod.mods;
              modValues = playerData.freemod.modSettings ?? null;
            }

            const difficulty = map.difficulties.find(d => d.name === diffName) || map.difficulties[0];
            modsManager.clearAllMods();
            if (modsToApply?.length) {
              modsToApply.forEach(modId => modsManager.toggleMod(modId));
            }
            multiplayerService.enterRound(gameStartAt).catch(err => console.warn(err));
            multiplayerService.keepAlive = true;
            void backgroundMusicManager.playMap(map, { startAtPreview: true, difficulty });
            onSelectMap({
              map, difficulty, activeMods: modsManager.getActiveMods(), scoreMultiplier: 1.0,
              // Everyone in the round plays Random from the same seed
              modSettings: modValues,
              placementSeed: Number.isInteger(countdown?.seed) ? countdown!.seed : null,
            });
            onNavigate('loading', { multiplayerRoomCode: roomCode });
          } else {
            setShowResults(true);
            setResultsScrollOffset(0);
          }
        }
        return;
      }
      setCountdownSeconds(remaining);
    };

    updateCountdown();
    countdownIntervalRef.current = setInterval(updateCountdown, 100);
    return () => { if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current); };
  }, [status, countdown, room?.map, room?.players, room?.settings?.freeplay, room?.settings?.freemod, roomCode, onNavigate, onSelectMap, setShowResults, setResultsScrollOffset]);

  useEffect(() => { if (status === 'waiting') hasNavigatedToGame.current = false; }, [status]);

  // The host's Escape cancels the countdown, except near the very end, when a cancel
  // couldn't reach the other players before their game loads
  useEffect(() => {
    if (!isHost || status !== 'countdown') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.repeat) return;
      const anchor = countdownAnchorRef.current;
      if (!anchor || !canCancelCountdown(anchor.deadline, performance.now())) return;
      e.preventDefault();
      cancelCountdown().catch(err => console.error(err));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isHost, status, cancelCountdown]);

  return countdownSeconds;
}
