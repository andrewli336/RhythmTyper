// After a retry, a local board is read again from IndexedDB with song select's query
// The global board is left alone, since only the server knows whether the play made it on

import { localBoard, type LocalBoardScore } from '../selection/selectionHelpers';
import type { BoardSort } from '../selection/selectionConstants';
import type { SelectionBoardRow } from '../../../hooks/selection/useScoreManagement';

// The board song select picked, the way it hands it over with the map
export interface BoardQuery {
  mode?: string;
  sort?: BoardSort;
  mods?: readonly string[] | null;
}

// The keys a local save gets written under
interface BoardKey {
  mapsetId?: string;
  difficultyName?: string;
}

// A copy of localDatabase's ScoreRecord, which gameplay isn't allowed to import
// It includes the player and replay field names that older rows use
interface LocalScore extends LocalBoardScore {
  username?: string;
  player?: string;
  userId?: string;
  maxCombo?: number | null;
  replayId?: string;
  replayHash?: string;
}

// The parts of song select's rows that the in-game board races against
export type BoardRow = Pick<SelectionBoardRow, 'player' | 'rawScore' | 'maxCombo' | 'replayId' | 'userId'>;

export const refreshesBoard = (query: BoardQuery | null | undefined, saved: BoardKey | null | undefined, { mapsetId, difficultyName }: BoardKey): boolean =>
  query?.mode === 'local' &&
  saved?.mapsetId === mapsetId &&
  saved?.difficultyName === difficultyName;

// Uses song select's order and mods filter, shaped like the rows it hands over
export const localBoardRows = (scores: LocalScore[], query: BoardQuery | null | undefined): BoardRow[] =>
  localBoard(scores, { sort: query?.sort, mods: query?.mods ?? null }).map((score: LocalScore) => ({
    player: score.username || score.player || (score.userId === 'guest' ? 'Guest' : 'Player'),
    rawScore: typeof score.score === 'number' ? Math.floor(score.score) : 0,
    maxCombo: score.maxCombo,
    replayId: score.replayId || score.replayHash || null,
    userId: score.userId,
  }));
