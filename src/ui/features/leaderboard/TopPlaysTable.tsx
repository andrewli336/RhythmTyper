import { audioManager } from '../../../core/managers/audioManager';
import { formatAccuracy } from '../../../lib/utils/ui/formatStats';
import { getCountryName } from '../../../lib/utils/locations';
import { ModBadges } from '../profile/ModBadges';
import Flag from '../../shared/Flag';
import { formatRelativeTime } from '../../../lib/utils/ui/relativeTime';
import PlayerCell from './PlayerCell';
import styles from './LeaderboardTable.module.css';
import type { NavigateTo } from '../../../hooks/navigation/useNavigation';
import type { CellUser } from './PlayerCell';
import type { TopPlayRow } from '../../../core/query/leaderboards';

interface TopPlaysTableProps {
  plays: TopPlayRow[];
  loading: boolean;
  user: CellUser | null | undefined;
  onNavigate: NavigateTo;
  onOpenProfile: (userId: string) => void;
}

// One grid template for both header and rows, so adding a column can't knock the table out of line
const GRID = styles.topPlaysGrid;

// Clicking a row opens the score, and the player and map cells open the profile and the map
function TopPlaysTable({ plays, loading, user, onNavigate, onOpenProfile }: TopPlaysTableProps) {
  return (
    <>
      <div className={`${styles.tableHeader} ${GRID}`}>
        <div className={styles.headerRank}>#</div>
        <div className={`${styles.headerCountry} ${styles.colCountry}`}>Country</div>
        <div className={styles.headerPlayer}>Player</div>
        <div className={styles.headerPlayer}>Map</div>
        <div className={`${styles.headerPlayCount} ${styles.colCombo}`}>Combo</div>
        <div className={styles.headerAccuracy}>Accuracy</div>
        <div className={styles.headerPP}>PP</div>
        <div className={`${styles.headerPlaytime} ${styles.colTime}`}>Time</div>
        <div className={`${styles.headerPlayCount} ${styles.colMods}`}>Mods</div>
      </div>

      <div className={styles.playerList}>
        {plays.map((play) => (
          <div
            key={play.scoreId}
            className={`${styles.playerRow} ${GRID}`}
            style={{ cursor: 'pointer' }}
            onClick={() => {
              audioManager.playButtonsound();
              onNavigate('scoreDetails', { scoreId: play.scoreId });
            }}
          >
            <div className={styles.rank}>
              #{play.rank}
            </div>

            <div className={`${styles.countryFlag} ${styles.colCountry}`}>
              <Flag
                countryCode={play.country}
                size="medium"
                title={getCountryName(play.country)}
              />
            </div>

            <PlayerCell
              userId={play.userId}
              username={play.username}
              profilePictureUrl={play.profilePictureUrl}
              user={user}
              onOpenProfile={onOpenProfile}
            />

            <div
              className={`${styles.username} ${styles.mapCell}`}
              onClick={(e) => {
                e.stopPropagation();
                audioManager.playButtonsound();
                onNavigate("mapInfo", {
                  // The map page loads the rest with its own query
                  map: {
                    mapsetId: play.mapId, songName: play.mapTitle, artistName: play.mapArtist
                  } as { mapsetId: string },
                });
              }}
              style={{
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: '2px',
                overflow: 'hidden'
              }}
            >
              <span style={{
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                fontWeight: 500
              }}>
                {play.mapTitle || 'Unknown'}
              </span>
              <span style={{
                fontSize: '0.8rem',
                color: 'var(--text-dim)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
              }}>
                [{play.difficultyName || 'Normal'}]
              </span>
            </div>

            <div className={`${styles.playCount} ${styles.colCombo}`} style={{ color: 'var(--text-primary)' }}>
              {play.maxCombo?.toLocaleString() || 0}x
            </div>

            <div className={styles.accuracy}>
              {formatAccuracy(play.accuracy)}
            </div>

            <div className={styles.ppValue}>
              {Math.round(play.pp).toLocaleString()}pp
            </div>

            <div className={`${styles.playtime} ${styles.colTime}`}>
              {formatRelativeTime(play.playedAt)}
            </div>

            <div className={`${styles.playCount} ${styles.colMods}`} style={{ fontSize: '0.85rem', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
              <ModBadges mods={play.mods} style={{ position: 'relative', right: 'auto', top: 'auto', transform: 'none' }} />
            </div>
          </div>
        ))}
      </div>

      {plays.length === 0 && !loading && (
        <div className={styles.emptyMessage}>
          <div>No plays data available.</div>
        </div>
      )}
    </>
  );
}

export default TopPlaysTable;
