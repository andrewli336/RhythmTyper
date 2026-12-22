import { useEffect } from 'react';
import { modsManager } from '../../core/systems/mods/modsSystem';
import { computeLiveScoreV2 } from '../../core/systems/scoring/scoreV2';
import { getNativePlaybackRate } from '../../core/play/liveRates';
import { getModdedStarRating } from '../../core/systems/maps/starRatingHelpers';
import { effectiveOD } from '../../core/systems/maps/moddedDifficulty';
import { configRunMods } from '../../core/systems/mods/runMods';
import type { EngineRef } from '../../core/systems/gameplay/engineState';
import type { LibraryMap } from '../../core/systems/maps/mapParts';
import type { GameplayDifficulty } from './useGameplayDifficulty';
import type { ModRef } from '../../../shared/types';
import type { JudgmentCounts } from '../../core/systems/gameplay/scoringSystem';

// What window.getGameState() returns (browser extensions and stream overlays read it)
interface ExportedGameState {
  time: number;
  pressedKeys: string[];
  score: number;
  scoreV2: number;
  accuracy: number;
  combo: number;
  maxCombo: number;
  judgments: JudgmentCounts;
  livePP: number | null;
  health: number;
  mapId: string | null;
  diffId: string | null;
  onlineDiffId: string | null;
  mods: ModRef[];
  playbackRate: number;
  starRating: number | null;
  overallDifficulty: number | null;
  isPaused: boolean;
}

declare global {
  interface Window {
    getGameState?: (() => ExportedGameState) | null;
  }
}

interface UseGameStateExportOptions {
  engineRef: EngineRef;
  map: LibraryMap | null | undefined;
  difficulty: GameplayDifficulty | null | undefined;
  showPauseMenu: boolean;
  showScoreScreen: boolean;
  expectedTotalJudgments: number;
}

// Exposes `window.getGameState` for browser extensions and stream overlays while the play is mounted
export function useGameStateExport({ engineRef, map, difficulty, showPauseMenu, showScoreScreen, expectedTotalJudgments }: UseGameStateExportOptions): void {
  useEffect(() => {
    window.getGameState = () => {
      const state = engineRef.current.state;
      const { scoringState } = state;
      // The run's own mods and values (a replay's or a room's), not the viewer's
      const run = configRunMods(state.gameplayConfig!, difficulty);
      return {
        time: state.time.currentTime,
        pressedKeys: Array.from(state.pressedKeys),
        // Including the mod multiplier, the way the HUD shows it
        score: Math.round(scoringState.score * modsManager.getScoreMultiplier()),
        scoreV2: Math.round(computeLiveScoreV2(scoringState, expectedTotalJudgments) * 1_000_000),
        accuracy: scoringState.accuracy,
        combo: scoringState.combo,
        maxCombo: scoringState.maxCombo,
        judgments: { ...scoringState.judgmentCounts },
        // The score screen's pp once it has one, else the live counter's (null unless Live PP is on)
        livePP: showScoreScreen && typeof state.serverPP === 'number' && state.serverPP >= 0
          ? state.serverPP : state.livePP,
        health: state.health,
        mapId: map?.mapsetId || null,
        // The .rtm's id, which is the difficulty's key in IndexedDB
        diffId: difficulty?.diffId ?? null,
        // The server's difficulty id saved at download, null for local maps
        onlineDiffId: difficulty?.onlineDiffId ?? null,
        mods: [...run.mods],
        // The rate the play runs at (speed mod or custom rate), not the watch speed
        playbackRate: getNativePlaybackRate(state),
        // The way song select shows them, for the run's mods
        starRating: difficulty ? getModdedStarRating(difficulty, map, run) : null,
        overallDifficulty: difficulty ? effectiveOD(difficulty, run) : null,
        isPaused: showPauseMenu
      };
    };
    return () => { window.getGameState = null; };
    // engineRef is a stable ref, so listing it doesn't change anything
  }, [engineRef, map, difficulty, showPauseMenu, showScoreScreen, expectedTotalJudgments]);
}
