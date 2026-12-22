// The map card the profile tabs share (FavoritesTab and MappedTab's lists)
import styles from './ProfileMapCard.module.css';
import { Icon } from '../../shared/Icon';
import { soundManager } from "../../../core/managers/soundManager";
import { getDifficultyColor } from "../../../core/rendering/canvasStars";
import { formatShortDate } from '../../../lib/utils/ui/dateFormat';
import { getStatusColor, getStatusLabel } from '../../../constants/mapStatus';
import type { NavigateTo } from '../../../hooks/navigation/useNavigation';
import type { RemoteMap } from '../../../core/systems/maps/mapLoader';

interface ProfileMapCardProps {
  map: RemoteMap;
  onNavigate: NavigateTo;
}

export default function ProfileMapCard({ map, onNavigate }: ProfileMapCardProps) {
  return (
    <div
      className={styles.mappedMapCard}
      onClick={() => {
        soundManager.playButtonsound();
        onNavigate('mapInfo', { map });
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.3)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.boxShadow = '0 2px 4px rgba(0, 0, 0, 0.2)';
      }}
    >
      <div className={styles.mappedCardImageContainer}>
        {map.backgroundImageUrl ? (
          <img
            src={map.backgroundImageUrl}
            alt=""
            className={styles.mappedCardImage}
          />
        ) : (
          <div className={styles.mappedCardImagePlaceholder}>
            <Icon name="music" size={28} />
          </div>
        )}
      </div>

      <div className={styles.mappedCardContent}>
        <div className={styles.mappedCardTitleSection}>
          <div className={styles.mappedSongTitle}>
            {map.songName}
            {map.explicit && <span className={styles.explicitBadge} style={{ display: 'inline-flex', verticalAlign: 'middle' }}><Icon name="explicit" size={14} /></span>}
          </div>
          <div className={styles.mappedArtistName}>by {map.artistName}</div>
        </div>

        <div className={styles.mappedCardStatsRow}>
          <span className={styles.mappedStatItem}>
            <span className={styles.mappedStatIcon} style={{ display: 'inline-flex' }}><Icon name="heart" size={14} /></span> {map.favoriteCount}
          </span>
          <span className={styles.mappedStatItem}>
            <span className={styles.mappedStatIcon} style={{ display: 'inline-flex' }}><Icon name="play" size={14} /></span> {map.playCount.toLocaleString()}
          </span>
          <span className={styles.mappedStatItem}>
            {formatShortDate(map.uploadedAt)}
          </span>
        </div>

        <div className={styles.mappedCardStatusSection}>
          <div
            className={styles.mappedStatusPill}
            style={{
              backgroundColor: getStatusColor(map.status)
            }}
          >
            {getStatusLabel(map.status).toUpperCase()}
          </div>

          <div className={styles.mappedDifficultyPills}>
            {map.difficulties && map.difficulties.length > 0 ? (
              map.difficulties.map((diff, index) => (
                <div
                  key={index}
                  className={styles.mappedDifficultyPill}
                  style={{
                    backgroundColor: getDifficultyColor(diff.starRating ?? 0)
                  }}
                  title={diff.starRating == null ? diff.name : `${diff.name} - ${diff.starRating.toFixed(2)}★`}
                />
              ))
            ) : (
              // Fallback for when there's no difficulty data
              <div
                className={styles.mappedDifficultyPill}
                style={{
                  backgroundColor: getDifficultyColor(0)
                }}
                title="No difficulty data"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
