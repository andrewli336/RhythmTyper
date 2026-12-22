// The difficulty this run plays, built for the run's mods and placement seed
// It gives the notes, bursts and typing sections, the time span they cover, the timing
// points, and how many judgments they're worth (mapDerivedData.ts)
import { useMemo } from 'react';
import { rollPlacementSeed } from "../../core/systems/gameplay/gameplayConfig";
import { buildGameplayNotes, buildGameplayBursts, buildTypingSections, computeFirstGameplayObjectTime, computeLastGameplayObjectTime, computeExpectedTotalJudgments } from "../../core/systems/gameplay/mapDerivedData";
import type { EngineRef } from '../../core/systems/gameplay/engineState';
import type { GameplayConfig } from '../../core/systems/gameplay/gameplayConfig';
import type { GameplayBurst } from '../../core/systems/gameplay/burstTracker';
import type { DifficultyData, DifficultyMeta } from '../../core/systems/maps/mapParts';
import type { GameAssets, GameDifficultyData } from '../../core/systems/maps/assetPreloader';
import type { MapNote, MapTypingSection, TimingPoint } from '../../types/notes';

// The run's difficulty: the loaded one, with its data on top of its metadata
// When nothing loaded it, this falls back to song select's metadata row
export type GameplayDifficulty = DifficultyMeta & Partial<DifficultyData>;

interface UseGameplayDifficultyOptions {
  engineRef: EngineRef;
  difficultyData: GameDifficultyData | null | undefined;
  difficulty: GameplayDifficulty | null | undefined;
  loadedAssets: GameAssets | null | undefined;
  gameplayConfig: GameplayConfig;
  isReplayMode: boolean;
  retryCount: number;
  testMode: boolean;
  startTime: number;
}

interface UseGameplayDifficultyResult {
  notes: MapNote[];
  bursts: GameplayBurst[];
  typingSections: MapTypingSection[];
  timingPoints: TimingPoint[];
  lastGameplayObjectTime: number;
  firstGameplayObjectTime: number;
  expectedTotalJudgments: number;
}

const DEFAULT_TIMING_POINTS: TimingPoint[] = [{ time: 0, bpm: 120, timeSignature: [4, 4] }];

export function useGameplayDifficulty({ engineRef, difficultyData, difficulty, loadedAssets, gameplayConfig, isReplayMode, retryCount, testMode, startTime }: UseGameplayDifficultyOptions): UseGameplayDifficultyResult {
  // Random placement rolls a new seed for each attempt, and the seed is saved with the play
  // so its replay rebuilds the same layout
  // Without random placement it stays null, and a retry keeps the same notes
  const placementSeed = useMemo(
    () => {
      if (!gameplayConfig.randomNotePlacement) return null;
      // A replay uses its saved seed, and no seed means the map's own layout
      // A multiplayer round uses its shared seed, and anything else gets a fresh one per attempt
      if (isReplayMode) return gameplayConfig.placementSeed;
      return gameplayConfig.placementSeed ?? rollPlacementSeed();
    },
    // retryCount isn't read, but it's listed so each attempt gets a fresh seed
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gameplayConfig, isReplayMode, retryCount]);
  engineRef.current.state.placementSeed = placementSeed;
  const notes = useMemo(
    () => buildGameplayNotes({ difficultyData, difficulty, gameplayConfig, placementSeed }),
    // Keyed on the notes themselves, not the objects around them, which get re-created
    // loadedAssets stands in for the difficulty, which arrives at the same time
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [difficultyData?.notes, testMode, startTime, loadedAssets, gameplayConfig, placementSeed]);

  // Burst notes, read separately from the notes (shared/bursts.ts)
  const bursts = useMemo(
    () => buildGameplayBursts({ difficultyData, difficulty, gameplayConfig, testMode, startTime }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [difficultyData?.bursts, difficultyData?.notes, testMode, startTime, gameplayConfig]);

  const typingSections = useMemo(
    () => buildTypingSections({ difficultyData, testMode, startTime }),
    // Only the sections are read from difficultyData
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [difficultyData?.typingSections, testMode, startTime]);

  // When the last gameplay object ends (for the map-end check)
  const lastGameplayObjectTime = useMemo(
    () => computeLastGameplayObjectTime(notes, typingSections, bursts), [notes, typingSections, bursts]);
  // ...and when the first one starts, since playtime counts the span in between
  const firstGameplayObjectTime = useMemo(
    () => computeFirstGameplayObjectTime(notes, typingSections, bursts), [notes, typingSections, bursts]);

  const timingPoints = difficultyData?.timingPoints || DEFAULT_TIMING_POINTS;

  const expectedTotalJudgments = useMemo(
    () => computeExpectedTotalJudgments(notes, typingSections, bursts),
    [notes, typingSections, bursts]);

  return {
    notes, bursts, typingSections, timingPoints,
    lastGameplayObjectTime, firstGameplayObjectTime, expectedTotalJudgments
  };
}
