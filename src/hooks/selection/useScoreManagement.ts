import { resolveDifficulty, localBoard, modsKeyOf } from '../../ui/features/selection/selectionHelpers';
import { useEffect, useCallback, useRef } from 'react';
import { getAllScoresForMap } from "../../core/systems/database/localDatabase";
import { queryClient } from "../../core/query/queryClient";
import { mapBoardQuery } from "../../core/query/maps";
import { eventBus, EVENTS } from "../../lib/utils/eventBus";
import { hasLeaderboard } from "../../../shared/mapStatus";
import { offlineDetector } from "../../core/services/offlineDetector";
import type { Grade, Judgments, ModRef } from '../../../shared/types';
import type { ModSettings } from '../../core/systems/gameplay/gameplayConfig';
import type { BoardSort } from '../../ui/features/selection/selectionConstants';
import type { LeaderboardMode } from './useSelectionStore';
import type { RenderDifficulty } from './useMapsForRender';
import type { SelectionMap, SelectionScope } from './selectionScope';

const BOARD_FETCH_DELAY_MS = 150;

// What the board shows
// `mods` is the board set for the selected mods, or null to show every play
export interface BoardQuery {
  mode: LeaderboardMode;
  sort: BoardSort;
  mods: string[] | null;
}

// A play before it becomes a board row: a renamed global row or a local ScoreRecord
interface BoardSource {
  userId?: string;
  username?: string;
  score?: number;
  accuracy?: number;
  mods?: ModRef[];
  grade?: Grade | null;
  date?: Date | number;
  replayId?: string | null;
  replayHash?: string;
  mapsetId?: string;
  mapId?: string;
  maxCombo?: number | null;
  judgmentCounts?: Partial<Judgments> | null;
  id?: string;
  pp?: number | null;
  modSettings?: ModSettings | null;
}

// A board row, global or local, shared with gameplay's board and the score overlay
export type SelectionBoardRow = {
  rank: number;
  player: string;
  // Formatted for display, rawScore is the number
  score: string;
  rawScore: number;
  accuracy: number;
  mods: ModRef[];
  grade: Grade;
  date: Date | number;
  isCurrentUser: boolean;
  replayId: string | null;
  userId: string | undefined;
  mapsetId: string | undefined;
  difficultyName: string | undefined;
  maxCombo: number | null | undefined;
  judgmentCounts: Partial<Judgments> | null | undefined;
  id: string | undefined;
  pp: number | null | undefined;
  modSettings: ModSettings | null;
};

export const useScoreManagement = ({
  user,
  selectedMap,
  selectedMapId,
  selectedRenderDifficulty,
  selectedDifficulty,
  leaderboardMode,
  leaderboardSort,
  boardModsOnly,
  activeMods,
  lastRefreshTime,
  scoresLoading,

  setLeaderboardScores,
  setScoresLoading,
  setScoresError,
  setLeaderboardScrollOffset,
  setLastRefreshTime,
}: SelectionScope): { loadScoresForMap: (mapId: string | null, mode: LeaderboardMode, mapData: SelectionMap | null) => Promise<void> } => {
  // Which difficulty row is on screen, by identity, since selectedDifficulty is only a position
  // It's a ref so the async loaders read the latest one
  const renderedDiffRef = useRef<RenderDifficulty | null>(null);
  renderedDiffRef.current = selectedRenderDifficulty || null;

  // A string, so selecting the same mods again doesn't refetch
  const modsFilterKey = boardModsOnly
    ? modsKeyOf((activeMods || []).map(mod => mod!.shortName))
    : null;

  const currentLeaderboardRequest = useRef<string | null>(null);

  const loadScoresForMap = useCallback(async (mapId: string | null, mode: LeaderboardMode, mapData: SelectionMap | null) => {
    if (!mapId) return;

    const requestId = `${mapId}_${selectedDifficulty}_${mode}_${leaderboardSort}_${modsFilterKey}_${Date.now()}`;
    currentLeaderboardRequest.current = requestId;

    const modsFilter = modsFilterKey === null ? null : modsFilterKey.split(',').filter(Boolean);

    try {
      setScoresError('');
      if (mode === 'global') {
        setScoresLoading(true);
      }

      let scores: BoardSource[] = [];

      if (mode === 'global') {
        if (mapData?.isOnline && mapData.difficulties?.length && hasLeaderboard(mapData.status)) {
          const difficultyName = resolveDifficulty(mapData, renderedDiffRef.current, selectedDifficulty)?.name;

          // Let the selection settle first, or holding an arrow key through ranked maps runs into
          // the API's per-IP read limit
          await new Promise(resolve => setTimeout(resolve, BOARD_FETCH_DELAY_MS));
          if (currentLeaderboardRequest.current !== requestId) return;

          try {
            // Through the query cache, so it's shared with the map page and refetched when stale
            const data = await queryClient.fetchQuery(mapBoardQuery(mapId,
              { difficulty: difficultyName, sort: leaderboardSort, mods: modsFilter, limit: 50 }));

            if (currentLeaderboardRequest.current !== requestId) return;

            scores = (data || []).map(score => ({
              ...score,
              mapId,
              date: score.at ? new Date(score.at) : new Date(),
              judgmentCounts: score.judgments || null, // the engine's name for the wire's `judgments`
              score: score.sc,
              accuracy: score.acc, // Already a percentage
              maxCombo: score.cb,
              grade: score.gr,
              mods: score.mods || [],
              replayId: score.replayId || null,
              userId: score.uid
            }));
          } catch (error) {
            // Offline the board is empty, but any other failure shows the error state
            if (!offlineDetector.isOffline()) throw error;
            scores = [];
          }
        }
      } else if (mode === 'local') {
        const diffName = resolveDifficulty(mapData, renderedDiffRef.current, selectedDifficulty)?.name;
        scores = localBoard(await getAllScoresForMap(mapData!.mapsetId, diffName, 1000),
          { sort: leaderboardSort, mods: modsFilter });

        if (currentLeaderboardRequest.current !== requestId) return;
      }

      const difficultyName = resolveDifficulty(mapData, renderedDiffRef.current, selectedDifficulty)?.name;

      const transformedScores = scores.map((score, index): SelectionBoardRow => {
        const scoreUserId = score.userId;
        const isCurrentUser = scoreUserId === user?.uid;

        // Show the name saved on the score, never "You" (the row is highlighted anyway)
        let playerName = score.username;
        if (!playerName && isCurrentUser) {
          playerName = user?.profile?.username || 'Guest';
        }
        if (!playerName) {
          playerName = scoreUserId === 'guest' ? 'Guest' : 'Player';
        }

        return {
          rank: index + 1,
          player: playerName,
          score: typeof score.score === 'number' ? Math.floor(score.score).toLocaleString() : '0',
          rawScore: typeof score.score === 'number' ? Math.floor(score.score) : 0,
          accuracy: score.accuracy || 0,
          mods: score.mods || [],
          grade: score.grade || 'F',
          date: score.date || new Date(),
          isCurrentUser: isCurrentUser,
          replayId: score.replayId || score.replayHash || null,
          userId: scoreUserId,
          mapsetId: score.mapsetId || score.mapId,
          difficultyName,
          maxCombo: score.maxCombo,
          judgmentCounts: score.judgmentCounts,
          id: score.id,
          pp: score.pp,
          modSettings: score.modSettings ?? null
        };
      });

      if (currentLeaderboardRequest.current !== requestId) {
        return;
      }

      setLeaderboardScores(transformedScores);
    } catch {
      if (currentLeaderboardRequest.current === requestId) {
        setScoresError('Failed to load scores');
        setLeaderboardScores([]);
      }
    } finally {
      if (currentLeaderboardRequest.current === requestId) {
        setScoresLoading(false);
      }
    }
  }, [user, selectedDifficulty, leaderboardSort, modsFilterKey, setScoresError, setScoresLoading, setLeaderboardScores]);

  // Keyed on which difficulty it is, not its position
  // The position stays 0 while the library first loads, so it wouldn't notice the change
  const selectedDiffId = renderedDiffRef.current?.diffId ?? null;

  useEffect(() => {
    setLeaderboardScrollOffset(0);

    if (selectedMap && selectedMapId) {
      void loadScoresForMap(selectedMapId, leaderboardMode, selectedMap);
    }
  // selectedMap is worked out from the id, and the id is the real dependency
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMapId, selectedDiffId, leaderboardMode, loadScoresForMap, setLeaderboardScrollOffset]);

  useEffect(() => {
    const handleFocus = () => {
      if (selectedMap && leaderboardMode === 'local' && !scoresLoading) {
        const currentTime = Date.now();
        if (currentTime - lastRefreshTime > 5000) {
          setLastRefreshTime(currentTime);
          void loadScoresForMap(selectedMapId, 'local', selectedMap);
        }
      }
    };

    window.addEventListener('focus', handleFocus);

    return () => {
      window.removeEventListener('focus', handleFocus);
    };
  }, [selectedMap, selectedMapId, leaderboardMode, loadScoresForMap, scoresLoading, lastRefreshTime, setLastRefreshTime]);

  useEffect(() => {
    const handleScoreSubmitted = (data: { mapId: string }) => {
      if (data.mapId === selectedMapId && leaderboardMode === 'global') {
        void loadScoresForMap(selectedMapId, 'global', selectedMap);
      }
    };

    eventBus.on(EVENTS.SCORE_SUBMITTED, handleScoreSubmitted);

    return () => {
      eventBus.off(EVENTS.SCORE_SUBMITTED, handleScoreSubmitted);
    };
  }, [selectedMap, selectedMapId, leaderboardMode, loadScoresForMap]);

  // A local score change (an imported .rtr replay, say) refreshes the local board
  useEffect(() => {
    const handleLocalScoresUpdated = (data: { mapsetId: string }) => {
      if (data.mapsetId === selectedMapId && leaderboardMode === 'local') {
        void loadScoresForMap(selectedMapId, 'local', selectedMap);
      }
    };

    eventBus.on(EVENTS.LOCAL_SCORES_UPDATED, handleLocalScoresUpdated);

    return () => {
      eventBus.off(EVENTS.LOCAL_SCORES_UPDATED, handleLocalScoresUpdated);
    };
  }, [selectedMap, selectedMapId, leaderboardMode, loadScoresForMap]);

  return {
    loadScoresForMap
  };
};
