// Loads a replay and turns it into a map selection for the loading screen

import { mapLoader } from '../systems/maps/mapLoader';
import { normalizeMods } from '../../../shared/scoring/odCalculations';
import { queryClient } from '../query/queryClient';
import { replayQuery } from '../query/replays';
import type { LibraryMap } from '../systems/maps/mapParts';
import type { ModRef } from '../../../shared/types';

// What a watch-replay navigation carries (a score row's replay link)
export interface ReplayNav {
  replayHash?: string;
  mapsetId?: string;
  score?: { mods?: unknown; mapsetId?: string; difficultyName?: string; [field: string]: unknown } | null;
  leaderboardScores?: unknown[];
  [field: string]: unknown;
}

// A local ReplayRecord (which core/play can't import) or GET /getReplay/:replayHash's `replay`
interface FetchedReplay {
  replayHash?: string;
  userId?: string;
  mapsetId?: string;
  mapId?: string;
  difficultyName?: string;
  inputs?: unknown[];
  metadata?: { mods?: ModRef[] };
  timestamp?: string | null;
}

export type ReplayData = ReplayNav & FetchedReplay;

export interface ReplayMapSelection {
  map: LibraryMap;
  difficulty: LibraryMap['difficulties'][number] | undefined;
  activeMods: never[];
  scoreMultiplier: number;
  leaderboardScores: unknown[];
}

type StartReplayResult = { replayData: ReplayData; mapSelection: ReplayMapSelection } | { error: string };

// Returns { replayData, mapSelection } or { error }
export async function startReplay(nav: ReplayNav): Promise<StartReplayResult> {
  let fullReplayData: FetchedReplay | null = null;

  if (nav.replayHash) {
    const { getReplay } = await import('../systems/database/localDatabase');
    fullReplayData = await getReplay(nav.replayHash);

    if (!fullReplayData) {
      // Not saved locally, so it's someone else's play, or from another device
      try {
        fullReplayData = (await queryClient.fetchQuery(replayQuery(nav.replayHash)) as { replay: FetchedReplay }).replay;
      } catch {
        return { error: 'Replay not found' };
      }
    }
  }

  const replayData: ReplayData = {
    ...nav,
    ...(fullReplayData || {}),
    score: nav.score
  };

  // Older replays didn't save the mods in their metadata, but the score has them
  // A copy, since the metadata may be the query cache's own object
  if (replayData.metadata && !replayData.metadata.mods && nav.score?.mods) {
    replayData.metadata = { ...replayData.metadata, mods: normalizeMods(nav.score.mods) };
  }

  await mapLoader.loadAllMaps();
  const map = mapLoader.getMap(nav.mapsetId || nav.score?.mapsetId);
  if (!map) return { error: 'Map not found for replay' };

  // Match the difficulty the replay was set on, otherwise fall back to the first one
  const diffName = nav.score?.difficultyName;
  const difficulty =
    (diffName && map.difficulties.find(d => d.name === diffName)) || map.difficulties[0];

  return {
    replayData,
    mapSelection: {
      map,
      difficulty,
      activeMods: [],
      scoreMultiplier: 1.0,
      // Without it, the in-game board only shows the player's own row
      leaderboardScores: nav.leaderboardScores || []
    }
  };
}
