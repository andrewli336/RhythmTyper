import { useEffect, useRef } from 'react';
import { formatAccuracy, formatPlayTime } from '../../../lib/utils/ui/formatStats';
import { getCountryName } from '../../../lib/utils/locations';
import Flag from '../../shared/Flag';
import { Icon } from '../../shared/Icon';
import PlayerCell from './PlayerCell';
import styles from './LeaderboardTable.module.css';
import type { PlayersBoardRow } from '../../../core/query/leaderboards';
import type { CellUser } from './PlayerCell';

interface RankChangeProps {
  player: PlayersBoardRow;
}

interface PlayersTableProps {
  players: PlayersBoardRow[];
  loading: boolean;
  error: string | null;
  user: CellUser | null | undefined;
  onOpenProfile: (userId: string) => void;
  sortBy: string;
  focusUserId?: string | null;
}

// How far the player moved since the last daily snapshot
// It shows NEW when there's no previous rank, otherwise an arrow and the distance
function RankChange({ player }: RankChangeProps) {
  if (player.previousRank == null) {
    return (
      <span className={styles.rankUp}>
        <Icon name="arrow-up" size={12} /> NEW
      </span>
    );
  }

  const change = player.rankChange ?? 0;
  if (change > 0) {
    return (
      <span className={styles.rankUp}>
        <Icon name="arrow-up" size={12} /> {player.rankChange}
      </span>
    );
  }

  if (change < 0) {
    return (
      <span className={styles.rankDown}>
        <Icon name="arrow-down" size={12} /> {Math.abs(change)}
      </span>
    );
  }

  return null;
}

// `sortBy` only matters on a phone, which keeps just the sorted number column
function PlayersTable({ players, loading, error, user, onOpenProfile, sortBy, focusUserId = null }: PlayersTableProps) {
  const sortClass = sortBy === 'rankedScore' ? ` ${styles.byScore}` : '';

  // Scroll the focused player's row into view once, the first time it's drawn
  const focusRowRef = useRef<HTMLDivElement>(null);
  const scrolledRef = useRef(false);
  useEffect(() => {
    if (scrolledRef.current || loading || !focusRowRef.current) return;
    scrolledRef.current = true;
    focusRowRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [players, loading]);

  return (
    <>
      <div className={`${styles.tableHeader}${sortClass}`}>
        <div className={styles.headerRank}>#</div>
        <div className={`${styles.headerChange} ${styles.colChange}`}></div>
        <div className={`${styles.headerCountry} ${styles.colCountry}`}>Country</div>
        <div className={styles.headerPlayer}>Player</div>
        <div className={styles.headerAccuracy}>Accuracy</div>
        <div className={`${styles.headerPlayCount} ${styles.colPlayCount}`}>Play count</div>
        <div className={`${styles.headerPP} ${styles.colPP}`}>Performance</div>
        <div className={`${styles.headerRankedScore} ${styles.colRankedScore}`}>Ranked score</div>
        <div className={`${styles.headerPlaytime} ${styles.colPlaytime}`}>Playtime</div>
      </div>

      <div className={styles.playerList}>
        {players.map((player) => (
          <div
            key={player.id}
            ref={player.id === focusUserId ? focusRowRef : null}
            className={`${styles.playerRow}${sortClass}`}
          >
            <div className={styles.rank}>
              #{player.rank}
            </div>

            <div className={`${styles.rankChange} ${styles.colChange}`}>
              <RankChange player={player} />
            </div>

            <div className={`${styles.countryFlag} ${styles.colCountry}`}>
              <Flag
                countryCode={player.country}
                size="medium"
                title={getCountryName(player.country)}
              />
            </div>

            <PlayerCell
              userId={player.id}
              username={player.username}
              profilePictureUrl={player.profilePictureUrl}
              user={user}
              onOpenProfile={onOpenProfile}
            />

            <div className={styles.accuracy}>
              {player.accuracy ? formatAccuracy(player.accuracy) : '0.00%'}
            </div>

            <div className={`${styles.playCount} ${styles.colPlayCount}`} style={{ color: 'var(--text-primary)' }}>
              {player.totalPlays.toLocaleString()}
            </div>

            <div className={`${styles.ppValue} ${styles.colPP}`}>
              {Math.round(player.totalPP).toLocaleString()}pp
            </div>

            <div className={`${styles.rankedScore} ${styles.colRankedScore}`}>
              {player.rankedScore.toLocaleString()}
            </div>

            <div className={`${styles.playtime} ${styles.colPlaytime}`}>
              {formatPlayTime(player.totalPlaytime)}
            </div>
          </div>
        ))}
      </div>

      {players.length === 0 && !loading && (
        <div className={styles.emptyMessage}>
          <div>No leaderboard data available.</div>
          {error && (
            <div style={{ fontSize: '0.9rem', marginTop: '0.5rem', color: 'var(--text-dim)' }}>
              Error: {error}
            </div>
          )}
        </div>
      )}
    </>
  );
}

export default PlayersTable;
