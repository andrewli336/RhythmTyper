import BrowseMapCard from './BrowseMapCard';
import type { CSSProperties, MouseEvent, Ref } from 'react';
import type { BrowseCardMap } from './BrowseMapCard';
import type { SessionUser } from '../../../core/services/auth';

interface MapGridProps {
  maps: BrowseCardMap[];
  loading: boolean;
  error: string | null;
  loadingMore: boolean;
  isSearchPending: boolean;
  isSearching: boolean;
  currentUser: SessionUser | null;
  userFavorites: ReadonlySet<string>;
  previewingMapId: string | null;
  previewProgress: number;
  downloadProgress: Record<string, number>;
  onMapClick: (map: BrowseCardMap) => void;
  onTogglePreview: (e: MouseEvent, map: BrowseCardMap) => void;
  onToggleFavorite: (e: MouseEvent, map: BrowseCardMap) => void;
  onDownload: (map: BrowseCardMap) => void;
  onNavigateToMap: (map: BrowseCardMap) => void;
  loadMoreRef: Ref<HTMLDivElement>;
  statusFilter?: string;
  uiScale?: number;
}
import styles from './MapGrid.module.css';

const MapGrid = ({
  maps, loading, error, loadingMore, isSearchPending, isSearching, currentUser,
  userFavorites, previewingMapId, previewProgress, downloadProgress, onMapClick,
  onTogglePreview, onToggleFavorite, onDownload, onNavigateToMap, loadMoreRef,
  statusFilter = 'all', uiScale = 1.0
}: MapGridProps) => {
  return (
    <>
      {error && (
        <div className={styles.errorMessage}>
          {error}
          <div className={styles.errorSubtext}>
            You can still browse and play your local maps while online features are temporarily unavailable.
          </div>
        </div>
      )}

      <div
        className={styles.mapGrid}
        style={{
          // The column rule lives in the stylesheet (the tablet and phone queries override it)
          '--card-min': `${400 * uiScale}px`,
          '--grid-gap': `${1.5 * uiScale}rem`,
          opacity: (isSearchPending || isSearching) ? 0.5 : 1,
          pointerEvents: (isSearchPending || isSearching) ? 'none' : 'auto'
        } as CSSProperties}
      >
        {maps.map((map) => (
          <BrowseMapCard
            key={map.mapsetId}
            map={map}
            currentUser={currentUser}
            isPreviewing={previewingMapId === map.mapsetId}
            previewProgress={previewProgress}
            downloadProgress={downloadProgress[map.mapsetId]}
            isFavorited={userFavorites.has(map.mapsetId)}
            statusFilter={statusFilter}
            onClick={() => onMapClick(map)}
            onPreview={(e) => onTogglePreview(e, map)}
            onFavorite={(e) => onToggleFavorite(e, map)}
            onDownload={async (e) => {
              e.stopPropagation();
              if (map.isDownloaded) {
                onNavigateToMap(map);
              } else {
                onDownload(map);
              }
            }}
            uiScale={uiScale}
          />
        ))}
      </div>

      {maps.length === 0 && !loading && !error && (
        <div className={styles.noResults}>
          No maps found matching your criteria
        </div>
      )}

      {/* When this scrolls into view, the next page loads */}
      {maps.length > 0 && <div ref={loadMoreRef} style={{ height: '1px' }} />}

      {loadingMore && (
        <div className={styles.loadingMore}>
          <div className={styles.spinner}></div>
          <span>Loading more maps...</span>
        </div>
      )}
    </>
  );
};

export default MapGrid;
