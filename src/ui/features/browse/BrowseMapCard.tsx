import { getDifficultyColor } from "../../../core/rendering/canvasStars";
import { getStatusColor, getStatusLabel } from '../../../constants/mapStatus';
import { getDisplayDate } from './browseHelpers';
import { formatShortDate } from '../../../lib/utils/ui/dateFormat';
import styles from './BrowseMapCard.module.css';
import { Icon } from '../../shared/Icon';
import { keyModeGroups } from '../../../core/systems/maps/keyMode';
import { keyModeColor, KEY_MODE_TEXT_COLOR } from '../../../constants/keyModeDisplay';
import type { CSSProperties, MouseEvent, MouseEventHandler } from 'react';
import type { BrowseCard } from '../../../core/query/browseRequest';
import type { SessionUser } from '../../../core/services/auth';
import type { KeyModeSource } from '../../../core/systems/maps/keyMode';
import type { DateInput } from '../../../lib/utils/ui/dateFormat';

interface BrowseCardDifficulty extends KeyModeSource {
  id?: string;
  starRating: number;
}

// The fields of a browse card that this draws (BrowseCard leaves them open)
export interface BrowseCardMap extends BrowseCard {
  songName?: string;
  artistName?: string;
  explicit?: boolean;
  status?: string;
  favoriteCount?: number;
  playCount: number;
  difficulties?: BrowseCardDifficulty[];
  rankedDate?: DateInput;
  qualifiedDate?: DateInput;
  lovedDate?: DateInput;
  uploadedAt?: DateInput;
  audioPreviewUrl?: string | null;
  previewTime?: number | null;
  rtmUrl?: string | null;
}

interface DifficultyPipsProps {
  difficulties: readonly BrowseCardDifficulty[];
  uiScale: number;
}

interface DifficultyGroupsProps {
  difficulties?: readonly BrowseCardDifficulty[];
  uiScale: number;
}

interface BrowseMapCardProps {
  map: BrowseCardMap;
  currentUser: SessionUser | null;
  onPreview: MouseEventHandler<HTMLDivElement>;
  onFavorite: MouseEventHandler<HTMLButtonElement>;
  onDownload: (e: MouseEvent<HTMLButtonElement>) => void;
  onClick: MouseEventHandler<HTMLDivElement>;
  downloadProgress: number | undefined;
  isPreviewing: boolean;
  previewProgress: number;
  isFavorited: boolean;
  statusFilter?: string;
  uiScale?: number;
}

const DifficultyPips = ({ difficulties, uiScale }: DifficultyPipsProps) => (
  <div className={styles.difficultyPills} style={{ gap: `${3 * uiScale}px` }}>
    {difficulties.map((diff, index) => (
      <div
        key={diff.id ?? index}
        className={styles.difficultyPill}
        style={{
          width: `${4 * uiScale}px`,
          height: `${20 * uiScale}px`,
          borderRadius: `${2 * uiScale}px`,
          backgroundColor: getDifficultyColor(diff.starRating)
        }}
      />
    ))}
  </div>
);

// If a map isn't all 30K, its pips are grouped under "30K"/"40K" capsules
const DifficultyGroups = ({ difficulties = [], uiScale }: DifficultyGroupsProps) => {
  const groups = keyModeGroups(difficulties);
  if (!groups) return <DifficultyPips difficulties={difficulties} uiScale={uiScale} />;
  return groups.map((group) => (
    <div key={group.keyCount} className={styles.keyModeGroup} style={{ gap: `${4 * uiScale}px` }}>
      <span
        className={styles.keyModePill}
        style={{
          height: `${18 * uiScale}px`,
          padding: `0 ${7 * uiScale}px`,
          borderRadius: `${12 * uiScale}px`,
          fontSize: `${11 * uiScale}px`,
          backgroundColor: keyModeColor(group.keyCount),
          color: KEY_MODE_TEXT_COLOR
        }}
      >
        <span className={styles.keyModeText}>{group.label}</span>
      </span>
      <DifficultyPips difficulties={group.difficulties} uiScale={uiScale} />
    </div>
  ));
};

const BrowseMapCard = ({
  map, currentUser, onPreview, onFavorite, onDownload, onClick,
  downloadProgress, isPreviewing, previewProgress, isFavorited, statusFilter = 'all',
  uiScale = 1.0
}: BrowseMapCardProps) => {
  const isDownloading = downloadProgress !== undefined;
  return (
    <div
      className={styles.mapCard}
      style={{
        borderLeft: `4px solid ${map.isDownloaded ? 'var(--status-success)' : '#aaaaaa'}`,
        borderRadius: `${12 * uiScale}px`,
        height: `${120 * uiScale}px`,
      }}
      onClick={onClick}
    >
      <div className={styles.cardImageContainer} style={{ '--thumb-size': `${120 * uiScale}px` } as CSSProperties}>
        {map.backgroundFiles && map.backgroundFiles.length > 0 ? (
          <img
            src={map.backgroundFiles[0].url}
            alt=""
            className={styles.cardImage}
            loading="lazy"
          />
        ) : (
          <div className={styles.cardImagePlaceholder} style={{ fontSize: `${2 * uiScale}rem` }}>
            <Icon name="music" size={Math.round(32 * uiScale)} />
          </div>
        )}

        <div
          className={`${styles.playOverlay} ${isPreviewing ? styles.playOverlayActive : ''}`}
          onClick={onPreview}
        >
          {isDownloading ? (
            <div className={styles.downloadProgressSmall} style={{ fontSize: `${0.9 * uiScale}rem` }}>
              {downloadProgress}%
            </div>
          ) : isPreviewing ? (
            <div className={styles.circularProgressContainer} style={{ width: `${48 * uiScale}px`, height: `${48 * uiScale}px` }}>
              <svg className={styles.circularProgressSvg} viewBox="0 0 48 48" style={{ width: `${48 * uiScale}px`, height: `${48 * uiScale}px` }}>
                <circle
                  cx="24"
                  cy="24"
                  r="20"
                  fill="none"
                  stroke="var(--border-subtle)"
                  strokeWidth="3"
                />
                <circle
                  cx="24"
                  cy="24"
                  r="20"
                  fill="none"
                  stroke="var(--status-success)"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={`${2 * Math.PI * 20}`}
                  strokeDashoffset={`${2 * Math.PI * 20 * (1 - previewProgress / 100)}`}
                  transform="rotate(-90 24 24)"
                />
              </svg>
              <span className={styles.pauseIconCircular}><Icon name="pause" size={Math.round(20 * uiScale)} /></span>
            </div>
          ) : (
            <span className={styles.playIconSmall}><Icon name="play" size={Math.round(22 * uiScale)} /></span>
          )}
        </div>
      </div>

      <div className={styles.cardMainContent} style={{ padding: `${0.5 * uiScale}rem ${1 * uiScale}rem`, gap: `${0.15 * uiScale}rem` }}>
        <div className={styles.cardTitleSection}>
          <h3 className={styles.songTitle} style={{ fontSize: `${0.95 * uiScale}rem` }}>
            {map.songName}
            {map.explicit && <span className={styles.explicitBadge} style={{ marginLeft: `${0.5 * uiScale}rem`, display: 'inline-flex', verticalAlign: 'middle' }}><Icon name="explicit" size={Math.round(15 * uiScale)} /></span>}
          </h3>
          <p className={styles.artistName} style={{ fontSize: `${0.8 * uiScale}rem` }}>by {map.artistName}</p>
        </div>

        <div className={styles.cardMapperSection} style={{ fontSize: `${0.7 * uiScale}rem` }}>
          <span className={styles.mapperName} style={{ fontSize: `${0.7 * uiScale}rem` }}>mapped by {map.mapper}</span>
        </div>

        <div className={styles.cardStatsRow} style={{ gap: `${1 * uiScale}rem`, fontSize: `${0.75 * uiScale}rem` }}>
          <span className={styles.statInline} style={{ gap: `${0.25 * uiScale}rem` }}>
            <span className={styles.statIcon} style={{ color: isFavorited ? 'var(--status-error)' : undefined, display: 'inline-flex' }}><Icon name="heart" size={Math.round(13 * uiScale)} /></span> {map.favoriteCount}
          </span>
          <span className={styles.statInline} style={{ gap: `${0.25 * uiScale}rem` }}>
            <span className={styles.statIcon} style={{ display: 'inline-flex' }}><Icon name="play" size={Math.round(13 * uiScale)} /></span> {map.playCount.toLocaleString()}
          </span>
          <span className={styles.statInline} style={{ gap: `${0.25 * uiScale}rem` }}>
            {formatShortDate(getDisplayDate(map, statusFilter))}
          </span>
        </div>

        <div className={styles.cardStatusSection} style={{ gap: `${0.5 * uiScale}rem` }}>
          <div className={styles.statusPill} style={{
            padding: `${2 * uiScale}px ${8 * uiScale}px`,
            borderRadius: `${12 * uiScale}px`,
            fontSize: `${11 * uiScale}px`,
            backgroundColor: getStatusColor(map.status)
          }}>
            {getStatusLabel(map.status).toUpperCase()}
          </div>

          <DifficultyGroups difficulties={map.difficulties} uiScale={uiScale} />
        </div>
      </div>

      <div className={styles.cardActionsSection} style={{ padding: `${0.5 * uiScale}rem`, minWidth: `${50 * uiScale}px` }}>
        {map.isOnline && currentUser && (
          <button
            onClick={onFavorite}
            className={styles.actionButton}
            aria-label={isFavorited ? 'Unfavorite' : 'Favorite'}
            style={{
              '--action-size': `${36 * uiScale}px`,
              fontSize: `${1.2 * uiScale}rem`,
              color: isFavorited ? 'var(--status-error)' : 'var(--text-dim)'
            } as CSSProperties}
          >
            <Icon name="heart" size="1.3em" />
          </button>
        )}

        <button
          onClick={onDownload}
          className={styles.actionButton}
          aria-label={map.isDownloaded ? 'Open in song select' : 'Download'}
          style={{
            '--action-size': `${36 * uiScale}px`,
            fontSize: `${1.2 * uiScale}rem`
          } as CSSProperties}
          disabled={isDownloading}
        >
          {isDownloading ? (
            <span>{downloadProgress}%</span>
          ) : map.isDownloaded ? (
            <Icon name="arrow-right" size="1.3em" />
          ) : (
            <Icon name="download" size="1.3em" />
          )}
        </button>
      </div>
    </div>
  );
};

export default BrowseMapCard;
