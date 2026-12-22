import { getStatusColor, getStatusLabel } from '../../../constants/mapStatus';
import { hasLeaderboard, MAP_STATUS } from '../../../../shared/mapStatus';
import { Icon } from '../../shared/Icon';
import styles from './MapInfoHeader.module.css';
import type { Dispatch, SetStateAction } from 'react';
import type { MapInfoDialog } from '../../../hooks/mapInfo/useMapActions';
import type { MapInfoMap } from '../../../hooks/mapInfo/useMapInfoData';

interface MapHeaderActionsProps {
  map: MapInfoMap;
  user: { uid: string } | null | undefined;
  isAdmin: boolean;
  isPlayingPreview: boolean;
  previewProgress: number;
  togglePreview: () => void;
  setOpenDialog: Dispatch<SetStateAction<MapInfoDialog>>;
  onEdit: () => void;
}

// The header's right column: status badge, preview, admin status buttons and Edit/Delete
export default function MapHeaderActions({
  map, user, isAdmin, isPlayingPreview, previewProgress, togglePreview, setOpenDialog,
  onEdit
}: MapHeaderActionsProps) {
  return (
    <div className={styles.headerActions}>
      <div style={{
        backgroundColor: getStatusColor(map.status),
        padding: '6px 16px',
        borderRadius: '9999px',
        display: 'inline-block'
      }}>
        <span style={{
          fontSize: '14px',
          fontWeight: '700',
          color: 'white',
          letterSpacing: '0.5px'
        }}>
          {getStatusLabel(map.status).toUpperCase()}
        </span>
      </div>

      {/* The preview button, under the status badge */}
      <button
        className={styles.playButton}
        style={{
          backgroundColor: isPlayingPreview ? '#22c55e' : 'var(--accent-primary)',
          position: 'relative',
          overflow: 'hidden',
          minWidth: '120px',
          marginTop: '1rem'
        }}
        onClick={togglePreview}
      >
        <Icon name={isPlayingPreview ? 'pause' : 'play'} />
        {isPlayingPreview && (
          <div className={styles.previewProgressBar}>
            <div className={styles.previewProgressFill} style={{ width: `${previewProgress}%` }} />
          </div>
        )}
      </button>

      <div className={styles.actionButtons}>
        {isAdmin && map.status === 'ranked' && (
          <button
            className={styles.rankButton}
            onClick={() => setOpenDialog('unrank')}
          >
            Unrank
          </button>
        )}
        {isAdmin && map.status === 'qualified' && (
          <>
            <button
              className={styles.rankButton}
              onClick={() => setOpenDialog('rank')}
            >
              Rank
            </button>
            <button
              className={styles.rankButton}
              onClick={() => setOpenDialog('disqualify')}
            >
              Disqualify
            </button>
          </>
        )}
        {isAdmin && map.status === 'unranked' && (
          <>
            <button
              className={styles.rankButton}
              onClick={() => setOpenDialog('qualify')}
              style={{ backgroundColor: getStatusColor(MAP_STATUS.QUALIFIED) }}
            >
              Qualify
            </button>
            <button
              className={styles.rankButton}
              onClick={() => setOpenDialog('rank')}
            >
              Rank
            </button>
          </>
        )}
        {isAdmin && map.status === 'loved' && (
          <button
            className={styles.rankButton}
            onClick={() => setOpenDialog('unlove')}
            style={{ backgroundColor: getStatusColor(MAP_STATUS.LOVED) }}
          >
            Unloved
          </button>
        )}
        {isAdmin && map.status !== 'loved' && map.status !== 'custom' && (
          <button
            className={styles.rankButton}
            onClick={() => setOpenDialog('love')}
            style={{ backgroundColor: getStatusColor(MAP_STATUS.LOVED) }}
          >
            Loved
          </button>
        )}
        {/* A mapper can't edit a map with a live leaderboard
           (ranked, qualified or loved), but admins can */}
        {(isAdmin || (user && map.mapperId === user.uid && !hasLeaderboard(map.status))) && (
          <>
            <button
              className={styles.editButton}
              onClick={onEdit}
            >
              Edit
            </button>
            <button
              className={styles.deleteButton}
              onClick={() => setOpenDialog('delete')}
            >
              Delete
            </button>
          </>
        )}
      </div>
    </div>
  );
}
