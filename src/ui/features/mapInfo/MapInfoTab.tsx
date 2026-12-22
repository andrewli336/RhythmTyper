import { formatTime } from '../../../lib/utils/ui/formatTime';
import { getDifficultyColor } from '../../../core/rendering/canvasStars';
import { formatDateTime } from '../../../lib/utils/ui/dateFormat';
import styles from './MapInfoTab.module.css';
import type { MapInfoMap } from '../../../hooks/mapInfo/useMapInfoData';

interface MapInfoTabProps {
  map: MapInfoMap;
}

// Tags come in either as an array or as one space-separated string
function tagList(tags: unknown): string[] {
  if (Array.isArray(tags)) return tags.filter((tag: string) => tag && tag.trim());
  if (typeof tags === 'string' && tags.trim()) return tags.trim().split(/\s+/).filter(tag => tag.trim());
  return [];
}

export default function MapInfoTab({ map }: MapInfoTabProps) {
  const tags = map.tags ? tagList(map.tags) : [];

  return (
    <div className={styles.infoContent}>
      <div className={styles.section}>
        <h3 className={styles.sectionTitle}>Difficulties</h3>
        <div className={styles.difficultiesGrid}>
          {map.difficulties?.map((diff, index) => (
            <div key={index} className={styles.difficultyCard}>
              <div
                className={styles.difficultyColor}
                style={{ backgroundColor: getDifficultyColor(diff.starRating!) }}
              />
              <div className={styles.difficultyInfo}>
                <span className={styles.difficultyName}>{diff.name}</span>
                <span className={styles.difficultyStats}>
                  {diff.starRating?.toFixed(2) || '?'}★ • OD{diff.overallDifficulty ?? '?'} • {diff.tapCount ?? diff.noteCount ?? 0} notes{(diff.catchCount || 0) > 0 ? ` • ${diff.catchCount} catch` : ''} • {formatTime(diff.length, { fallback: '?:??' })}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.section}>
        <h3 className={styles.sectionTitle}>Statistics</h3>
        <div className={styles.statsGrid}>
          <div className={styles.statItem}>
            <span className={styles.statLabel}>Plays</span>
            <span className={styles.statValue}>
              {map.playCount != null ? map.playCount.toLocaleString() : 'N/A'}
            </span>
          </div>
          <div className={styles.statItem}>
            <span className={styles.statLabel}>Favorites</span>
            <span className={styles.statValue}>
              {map.favoriteCount != null ? map.favoriteCount : 'N/A'}
            </span>
          </div>
          <div className={styles.statItem}>
            <span className={styles.statLabel}>Date added</span>
            <span className={styles.statValue}>
              {map.uploadedAt ? formatDateTime(map.uploadedAt) : 'Unknown'}
            </span>
          </div>
          {map.status === 'ranked' && map.rankedDate && (
            <div className={styles.statItem}>
              <span className={styles.statLabel}>Ranked</span>
              <span className={styles.statValue}>
                {formatDateTime(map.rankedDate)}
              </span>
            </div>
          )}
          {map.status === 'loved' && map.lovedDate && (
            <div className={styles.statItem}>
              <span className={styles.statLabel}>Loved</span>
              <span className={styles.statValue}>
                {formatDateTime(map.lovedDate)}
              </span>
            </div>
          )}
        </div>
      </div>

      {map.description && (
        <div className={styles.section}>
          <h3 className={styles.sectionTitle}>Description</h3>
          <p className={styles.description}>{map.description}</p>
        </div>
      )}

      {tags.length > 0 && (
        <div className={styles.section}>
          <h3 className={styles.sectionTitle}>Tags</h3>
          <div className={styles.tagsList}>
            {tags.map((tag, index) => (
              <span key={index} className={styles.tag}>{tag}</span>
            ))}
          </div>
        </div>
      )}

      {map.versionHistory && map.versionHistory.length > 0 && (
        <div className={styles.section}>
          <h3 className={styles.sectionTitle}>Version History</h3>
          <div className={styles.versionHistory}>
            {map.versionHistory.map((entry, index) => {
              const when = formatDateTime(entry.timestamp, ' at ');
              return (
                <div key={index} className={styles.versionEntry}>
                  <span className={styles.versionNumber}>v{entry.version}{entry.patchNotes ? ':' : ''}</span>
                  {entry.patchNotes && <span className={styles.versionPatchNotes}>{entry.patchNotes}</span>}
                  <span className={styles.versionDate}>{when}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {map.nominations?.length ? (
        <div className={styles.section}>
          <h3 className={styles.sectionTitle}>Nominations ({map.nominations.length}/2)</h3>
          <div className={styles.versionHistory}>
            {map.nominations.map((nom, index) => {
              const when = formatDateTime(nom.nominatedAt, ' at ');
              return (
                <div key={index} className={styles.versionEntry}>
                  <span className={styles.versionNumber}>{nom.nominatorUsername}</span>
                  <span className={styles.versionDate}>{when}</span>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}
