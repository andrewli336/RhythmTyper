import { formatDateTime } from '../../../lib/utils/ui/dateFormat';
import UserListContextMenu from '../../shared/UserListContextMenu';
import { Icon } from '../../shared/Icon';
import styles from './MapInfoHeader.module.css';
import type { ComponentProps, MouseEventHandler, RefObject } from 'react';
import type { NavigateTo } from '../../../hooks/navigation/useNavigation';
import type { AnchoredMenuPosition } from '../../../hooks/useAnchoredMenu';
import type { MapInfoMap } from '../../../hooks/mapInfo/useMapInfoData';

export interface MapHeaderInfoProps {
  map: MapInfoMap;
  onNavigate: NavigateTo;
  downloadProgress: number | null;
  isDownloaded: boolean;
  onPlay: () => void;
  isFavorited: boolean;
  toggleFavorite: () => void;
  handleFavoriteContextMenu: MouseEventHandler<HTMLButtonElement>;
  headerIconButtonsRef: RefObject<HTMLDivElement | null>;
  favoritesMenu: AnchoredMenuPosition | null;
  fetchFavoritesPage: ComponentProps<typeof UserListContextMenu>['fetchPage'];
  closeFavoritesMenu: () => void;
}

// The header's left column: title, artist, mapper, dates, and the download/play and favourite buttons
export default function MapHeaderInfo({
  map, onNavigate, downloadProgress, isDownloaded, onPlay, isFavorited,
  toggleFavorite, handleFavoriteContextMenu, headerIconButtonsRef, favoritesMenu,
  fetchFavoritesPage, closeFavoritesMenu
}: MapHeaderInfoProps) {
  return (
    <div className={styles.headerInfo}>
      <h1 className={styles.title}>
        {map.songName}
        {map.hasVideo && (
          <span style={{
            backgroundColor: '#8b5cf6',
            color: 'var(--text-primary)',
            padding: '3px 10px',
            borderRadius: '9999px',
            fontSize: '0.6em',
            marginLeft: '16px',
            fontWeight: 'bold',
            verticalAlign: 'middle',
            display: 'inline-block'
          }}>VIDEO</span>
        )}
      </h1>
      <h2 className={styles.artist}>by {map.artistName}</h2>
      <div className={styles.metaInfo}>
        <span className={styles.language}>
          {map.language ? map.language.charAt(0).toUpperCase() + map.language.slice(1) : 'Instrumental'}
        </span>
        {map.explicit && (
          <span className={styles.explicit} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}><Icon name="explicit" size={14} /> Explicit</span>
        )}
      </div>
      <p className={styles.mapper}>
        mapped by <span
          className={styles.mapperName}
          onClick={() => {
            if (map.mapperId) {
              onNavigate('profile', { userId: map.mapperId });
            }
          }}
          style={{
            cursor: map.mapperId ? 'pointer' : 'default',
            textDecoration: map.mapperId ? 'underline' : 'none'
          }}
        >
          {map.mapper}
        </span>
      </p>
      <p className={styles.submittedDate}>
        submitted {formatDateTime(map.uploadedAt)}
        {map.rankedDate && map.status === 'ranked' && ` • ranked ${formatDateTime(map.rankedDate)}`}
        {map.lovedDate && map.status === 'loved' && ` • loved ${formatDateTime(map.lovedDate)}`}
      </p>

      <div className={styles.headerIconButtons} ref={headerIconButtonsRef}>
        {downloadProgress !== null ? (
          <button className={styles.iconButton} disabled>
            <span style={{ fontSize: '0.8rem' }}>{downloadProgress}%</span>
          </button>
        ) : (
          <button
            className={styles.iconButton}
            onClick={onPlay}
            title={isDownloaded ? 'Go to map selection' : 'Download'}
          >
            {isDownloaded ? <Icon name="arrow-right" /> : <Icon name="download" />}
          </button>
        )}

        {/* Right-click the favourite button to see who favourited the map */}
        <button
          className={styles.iconButton}
          onClick={toggleFavorite}
          onContextMenu={handleFavoriteContextMenu}
        >
          <span style={{ color: isFavorited ? '#ef4444' : '#9ca3af', display: 'inline-flex' }}>
            <Icon name="heart" size={24} />
          </span>
        </button>

        {favoritesMenu && (
          <UserListContextMenu
            x={favoritesMenu.x}
            y={favoritesMenu.y}
            title="Favorited by"
            emptyText="No favorites"
            fetchPage={fetchFavoritesPage}
            onSelectUser={(u) => onNavigate('profile', { userId: u.uid })}
            onClose={closeFavoritesMenu}
            positionMode="absolute"
            scaled={false}
          />
        )}
      </div>
    </div>
  );
}
