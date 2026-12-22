import { useEffect, useCallback, useRef } from 'react';
import { resolvePlaybackRate } from '../../core/play/liveMods';
import { SPEED_MOD_IDS } from "../../core/systems/mods/modsSystem";
import { backgroundMusicManager } from "../../core/managers/backgroundMusicManager";
import { modsManager } from "../../core/systems/mods/modsSystem";
import { mapLoader } from "../../core/systems/maps/mapLoader";
import settingsManager from "../../core/managers/settingsManager";
import { consumeGameplayAudioHandoff } from "../../core/managers/audio/gameplayAudioHandoff";
import { getMapId, resolveDifficulty } from '../../ui/features/selection/selectionHelpers';
import type { ModDefinition } from '../../core/systems/mods/modsSystem';
import type { DifficultyMeta } from '../../core/systems/maps/mapParts';
import type { RenderDifficulty } from './useMapsForRender';
import type { SelectionMap, SelectionScope } from './selectionScope';

interface SelectAndPlayOptions {
  forceReplay?: boolean;
  withScroll?: boolean;
  difficultyIndex?: number;
  diffId?: string | null;
}

export interface SelectionAudio {
  playMapAudio: (map: SelectionMap | null, forceReplay?: boolean, difficulty?: DifficultyMeta | RenderDifficulty | null) => void;
  selectAndPlayMap: (map: SelectionMap | undefined, options?: SelectAndPlayOptions) => void;
}

// Song select audio: previews at the mods' rate, resuming from gameplay, and rate changes
export const useSelectionAudio = (deps: SelectionScope): SelectionAudio => {
  const {
    selectedMapId, activeMods, setActiveMods, setSelectedMapId, selectDifficulty,
    onMenuMapChange, scrollToMapRef
  } = deps;

  // Refs keep the callbacks stable, since the initial-load effect captures selectAndPlayMap once
  const activeModsRef = useRef(activeMods);
  const selectedMapIdRef = useRef(selectedMapId);

  useEffect(() => {
    activeModsRef.current = activeMods;
  }, [activeMods]);

  useEffect(() => {
    selectedMapIdRef.current = selectedMapId;
  }, [selectedMapId]);

  useEffect(() => {
    const handoff = consumeGameplayAudioHandoff();
    if (handoff.active) {
      const gameplayMap = handoff.map;

      if (gameplayMap && gameplayMap.map) {
        // Metadata only, since backgroundMusicManager loads the audio in its combined load
        const fullMap = mapLoader.getMap(gameplayMap.map.mapsetId)
          || gameplayMap.map;

        const { playbackRate, preservesPitch } = resolvePlaybackRate(modsManager.getActiveMods());

        const difficulty = gameplayMap.difficulty;
        const isSameMap = backgroundMusicManager.isPlayingSongOf(fullMap, difficulty);

        if (isSameMap && backgroundMusicManager.isPlaying()) {
          backgroundMusicManager.updatePlaybackRate(playbackRate, preservesPitch);
        } else {
          void backgroundMusicManager.playMap(fullMap, {
            volume: 1.0,
            fadeIn: false,
            startTime: 0,
            playbackRate: playbackRate,
            preservesPitch: preservesPitch,
            difficulty
          });
        }
      }
    }
  }, []);

  useEffect(() => {
    const unsubscribeMods = modsManager.subscribe((mods) => {
      const prevMods = activeModsRef.current;
      setActiveMods(mods);

      const getRateMod = (modList: readonly (ModDefinition | undefined)[]) => modList.find(mod =>
        SPEED_MOD_IDS.includes(mod?.id!) || mod?.id === 'custom-rate'
      );
      if (getRateMod(mods)?.id !== getRateMod(prevMods)?.id) {
        const { playbackRate, preservesPitch } = resolvePlaybackRate(mods);
        backgroundMusicManager.updatePlaybackRate(playbackRate, preservesPitch);
      }
    });

    setActiveMods(modsManager.getActiveMods());

    const unsubscribe = settingsManager.subscribe('mods', (_category, key) => {
      if ((key === 'customPlaybackRate' || key === 'preservePitch') && modsManager.isModActive('custom-rate')) {
        const { playbackRate, preservesPitch } = resolvePlaybackRate(modsManager.getActiveMods());
        backgroundMusicManager.updatePlaybackRate(playbackRate, preservesPitch);
      }
    });

    return () => {
      unsubscribeMods();
      unsubscribe();
    };
  }, [setActiveMods]);

  const playMapAudio = useCallback((map: SelectionMap | null, forceReplay = false, difficulty: DifficultyMeta | RenderDifficulty | null = null) => {
    if (!map) return;

    const { playbackRate, preservesPitch } = resolvePlaybackRate(modsManager.getActiveMods());

    // Don't await the audio, or the parse would run before the manager's 80ms wait for more
    // changes, and unzip the archive on every keypress
    const fullMap = mapLoader.getMap(map.mapsetId) || map;
    // A render copy doesn't carry any audio fields, so find the loader's difficulty by id
    const fullDifficulty = (difficulty?.diffId
      && mapLoader.getDifficulty(map.mapsetId, difficulty.diffId)) || difficulty;
    void backgroundMusicManager.playMap(fullMap, {
      volume: 1.0,
      fadeIn: false,
      startAtPreview: true,
      forceReplay: forceReplay,
      playbackRate: playbackRate,
      preservesPitch: preservesPitch,
      difficulty: fullDifficulty
    });
  }, []);

  // Takes the map, not a position
  // `diffId` picks the song, because `difficultyIndex` is a row in the rendered list, not
  // in the loader's array
  const selectAndPlayMap = useCallback((map: SelectionMap | undefined, { forceReplay = true, withScroll = false, difficultyIndex = 0, diffId = null }: SelectAndPlayOptions = {}) => {
    const mapId = getMapId(map);
    if (!mapId) return;

    if (mapId === selectedMapIdRef.current && !forceReplay) return;

    setSelectedMapId(mapId);
    selectDifficulty(difficultyIndex);

    onMenuMapChange?.(map!);

    // The song of the difficulty being selected along with it, which might be its own
    const difficulty = resolveDifficulty(map, diffId ? { diffId } : null, difficultyIndex) ?? null;

    playMapAudio(map!, forceReplay, difficulty);
    if (withScroll) {
      scrollToMapRef.current?.(mapId, map!.difficulties?.length ? difficultyIndex : null);
    }
  }, [playMapAudio, setSelectedMapId, selectDifficulty, onMenuMapChange, scrollToMapRef]);

  return {
    playMapAudio,
    selectAndPlayMap
  };
};
