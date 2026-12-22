import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatAccuracy, formatNumber } from "../../../lib/utils/ui/formatStats";
import { mapBoardQuery, mapDifficultiesQuery } from "../../../core/query/maps";
import { soundManager } from "../../../core/managers/soundManager";
import { formatRelativeTime } from "../../../lib/utils/ui/relativeTime";
import { sortMods } from "../../../core/systems/mods/modUtils";
import { hasLeaderboard, type MapStatus } from '../../../../shared/mapStatus';
import type { MapBoardRow } from '../../../core/query/maps';
import ScoreRow from './ScoreRow';
import styles from './MapLeaderboard.module.css';

// Queries under the map's key, so submitted scores, status changes and uploads refresh them
// See core/query/invalidate.ts
interface MapLeaderboardProps {
  mapId: string | null | undefined;
  defaultDifficulty?: string;
  onUserClick?: (uid: string) => void;
  onDifficultyChange?: (difficulty: string) => void;
  status?: MapStatus | null;
}

function MapLeaderboard({ mapId, defaultDifficulty = 'Normal', onUserClick, onDifficultyChange, status = null }: MapLeaderboardProps) {
  // { mapsetId, name }, so a picked difficulty only applies to the map it was picked on
  const [chosen, setChosen] = useState<{ mapsetId: string | null | undefined; name: string } | null>(null);

  // Assumes a board until the parent loads so a ranked map doesn't flash "no leaderboard"
  const showsLeaderboard = status === null || hasLeaderboard(status);

  const { data: difficulties = [] } = useQuery(mapDifficultiesQuery(mapId));
  // The default, unless the map doesn't have a difficulty with that name
  const fallbackDifficulty = difficulties.length > 0 && !difficulties.some(d => d.name === defaultDifficulty)
    ? difficulties[0]!.name : defaultDifficulty;
  const selectedDifficulty = chosen && chosen.mapsetId === mapId ? chosen.name : fallbackDifficulty;

  // The map page's Edit button opens whichever difficulty is shown here
  useEffect(() => {
    onDifficultyChange?.(selectedDifficulty);
  }, [selectedDifficulty, onDifficultyChange]);

  const board = useQuery(mapBoardQuery(mapId, { difficulty: selectedDifficulty }));
  const leaderboard = board.data ?? [];
  const loading = board.isPending;
  const error = board.error?.message ?? null;

  const handleDifficultyChange = (difficulty: string) => {
    soundManager.playButtonsound();
    setChosen({ mapsetId: mapId, name: difficulty });
  };

  const renderLeaderboardEntry = (entry: MapBoardRow) => (
    <ScoreRow
      key={entry.sid}
      rank={entry.rank}
      username={entry.username || 'Unknown'}
      timeAgo={formatRelativeTime(entry.at)}
      score={formatNumber(entry.sc)}
      accuracy={formatAccuracy(entry.acc)}
      combo={`${entry.cb}x`}
      mods={sortMods(Array.isArray(entry.mods) ? entry.mods : [])}
      pp={`${Math.round(entry.pp)}pp`}
      onClick={() => onUserClick?.(entry.uid)}
    />
  );

  if (loading) {
    return <div className={styles.loading}>Loading leaderboard...</div>;
  }

  if (error) {
    return <div className={styles.error}>Error: {error}</div>;
  }

  return (
    <div className={styles.container}>
      {difficulties.length > 0 && (
        <div className={styles.difficultyTabs}>
          {difficulties.map(diff => (
            <button
              key={diff.name}
              className={`${styles.difficultyTab} ${selectedDifficulty === diff.name ? styles.difficultyTabActive : ''}`}
              onClick={() => handleDifficultyChange(diff.name)}
            >
              <div className={styles.diffInfo}>
                <span>{diff.name}</span>
                {diff.starRating > 0 && (
                  <span className={styles.starRating}>{diff.starRating.toFixed(1)}★</span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      <div className={styles.leaderboardContainer}>
        {leaderboard.length > 0 ? (
          leaderboard.map(renderLeaderboardEntry)
        ) : showsLeaderboard ? (
          <div className={styles.noScores}>No scores</div>
        ) : (
          <div className={styles.noScores}>
            {status === 'custom'
              ? 'Custom maps (spacebar or catch notes) don’t have a leaderboard'
              : 'This map is unranked — no leaderboard'}
          </div>
        )}
      </div>
    </div>
  );
}

export default MapLeaderboard;