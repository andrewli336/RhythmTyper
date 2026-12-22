// The rows the in-game board races against
// A freshly read board waits until the next retry, so the race doesn't reshuffle mid-attempt

import { useEffect, useRef, useState } from 'react';
import { eventBus, EVENTS } from '../../lib/utils/eventBus';
import { refreshesBoard } from '../../ui/features/gameplay/retryBoard';
import type { BoardQuery, BoardRow } from '../../ui/features/gameplay/retryBoard';
import type { EventPayloads } from '../../lib/utils/eventBus';

// What the board reads from the selection it was launched with
export interface RetryBoardSelection {
  leaderboardScores?: BoardRow[];
  boardQuery?: BoardQuery;
  map?: { mapsetId?: string; id?: string } | null;
  difficulty?: { name?: string } | null;
}

export interface UseRetryBoardOptions {
  selectedMap: RetryBoardSelection | null | undefined;
  retryCount: number;
  reloadBoard: (() => Promise<BoardRow[] | null | undefined>) | null | undefined;
}

export function useRetryBoard({ selectedMap, retryCount, reloadBoard }: UseRetryBoardOptions): BoardRow[] | undefined {
  const [rows, setRows] = useState<BoardRow[] | undefined>(selectedMap?.leaderboardScores);
  const pendingRef = useRef<BoardRow[] | null>(null);

  const query = selectedMap?.boardQuery;
  // The keys the local save writes under (scoreSubmissionService.submitScore)
  const mapsetId = selectedMap?.map?.mapsetId || selectedMap?.map?.id || 'unknown';
  const difficultyName = selectedMap?.difficulty?.name || 'default';

  useEffect(() => {
    const onLocalScoresUpdated = (saved: EventPayloads['local_scores_updated']) => {
      if (!reloadBoard || !refreshesBoard(query, saved, { mapsetId, difficultyName })) return;
      reloadBoard()
        .then(rows => { if (rows) pendingRef.current = rows; })
        .catch(error => console.warn(error));
    };
    eventBus.on(EVENTS.LOCAL_SCORES_UPDATED, onLocalScoresUpdated);
    return () => eventBus.off(EVENTS.LOCAL_SCORES_UPDATED, onLocalScoresUpdated);
  }, [query, mapsetId, difficultyName, reloadBoard]);

  useEffect(() => {
    if (!pendingRef.current) return;
    setRows(pendingRef.current);
    pendingRef.current = null;
  }, [retryCount]);

  return rows;
}
