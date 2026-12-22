// The results board's rows, which are live scores until the submitted results arrive,
// and how the overlay shows a row
import { scoreV2ToDisplay } from '../../../core/systems/scoring/scoreV2';
import type { LiveScore, RoomResult } from '../../../core/services/multiplayer/roomData';
import type { RoomListResult } from '../../../hooks/multiplayer/useMultiplayerRoom';

// A submitted result, or a live score until results arrive
// The fields after `rank` come from whichever one it is
export interface RoomScoreEntry {
  rank: number;
  uid: string;
  username: string;
  score?: number;
  scoreV2?: number;
  accuracy?: number;
  maxCombo?: number;
  isCurrentUser?: boolean;
  pp?: number;
  mods?: string[];
  grade?: string;
  judgments?: RoomResult['judgments'];
  finishedAt?: number;
}

export function buildDisplayEntries(
  results: readonly RoomListResult[], liveScores: Record<string, LiveScore>, rankByScoreV2: boolean, myUid: string | null | undefined
): RoomScoreEntry[] {
  const hasResultsData = results.length > 0;
  return hasResultsData
    ? results.map((r, i) => ({ ...r, rank: i + 1 }))
    : Object.entries(liveScores).map(([uid, data]) => ({
        uid,
        username: data.username || 'Player',
        score: data.score || 0,
        scoreV2: data.scoreV2 || 0,
        maxCombo: data.maxCombo || 0,
        accuracy: data.accuracy || 0,
        isCurrentUser: uid === myUid,
      })).sort((a, b) => rankByScoreV2
        ? (b.scoreV2 || 0) - (a.scoreV2 || 0)
        : b.score - a.score).map((r, i) => ({ ...r, rank: i + 1 }));
}

export function scoreOverlayOf(entry: RoomScoreEntry, rankByScoreV2: boolean) {
  return {
    rank: entry.rank,
    player: entry.username,
    score: rankByScoreV2 ? scoreV2ToDisplay(entry.scoreV2 ?? 0) : (entry.score ?? 0),
    accuracy: entry.accuracy,
    maxCombo: entry.maxCombo,
    pp: entry.pp,
    mods: entry.mods,
    grade: entry.grade || '',
    judgmentCounts: entry.judgments || null,
    date: entry.finishedAt || null,
    userId: entry.uid,
  };
}
