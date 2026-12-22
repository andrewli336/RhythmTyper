import styles from './profileTabs.module.css';
import ProfileMapCard from './ProfileMapCard';
import type { RemoteMap } from '../../../core/systems/maps/mapLoader';
import type { NavigateTo } from '../../../hooks/navigation/useNavigation';

interface FavoritesTabProps {
  favoriteMaps: readonly RemoteMap[];
  loadingFavorites: boolean;
  onNavigate: NavigateTo;
}

export default function FavoritesTab({
  favoriteMaps, loadingFavorites, onNavigate
}: FavoritesTabProps) {
  return (
    <div className={styles.tabContent}>
      <h3 className={styles.sectionTitle}>Favorite Maps ({favoriteMaps.length})</h3>
      {loadingFavorites ? (
        <div className={styles.loading}>Loading favorite maps...</div>
      ) : favoriteMaps.length > 0 ? (
        <div className={styles.mappedMapsList}>
          {favoriteMaps.map((map) => (
            <ProfileMapCard key={map.mapsetId} map={map} onNavigate={onNavigate} />
          ))}
        </div>
      ) : (
        <div className={styles.noData}>No favorite maps</div>
      )}
    </div>
  );
}
