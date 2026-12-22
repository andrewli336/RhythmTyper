import tabStyles from './profileTabs.module.css';
import ownStyles from './MostPlayedTab.module.css';
import { soundManager } from "../../../core/managers/soundManager";
import type { NavigationParams } from '../../../core/navigation/navigationStack';
import type { MostPlayedCard } from '../../../hooks/profile/useProfileTabs';
import type { NavigateTo } from '../../../hooks/navigation/useNavigation';

interface MostPlayedTabProps {
  mostPlayedMaps: readonly MostPlayedCard[];
  loadingMostPlayed: boolean;
  onNavigate: NavigateTo;
}

const styles = { ...tabStyles, ...ownStyles };

export default function MostPlayedTab({ mostPlayedMaps, loadingMostPlayed, onNavigate }: MostPlayedTabProps) {
  return (
    <div className={styles.tabContent}>
      <h3 className={styles.sectionTitle}>Most Played Maps</h3>
      {loadingMostPlayed ? (
        <div className={styles.loading}>Loading most played maps...</div>
      ) : mostPlayedMaps.length > 0 ? (
        <div className={styles.mostPlayedList}>
          {mostPlayedMaps.map((item, index) => (
            <div
              key={`${item.bid}-${item.diff}`}
              className={styles.mostPlayedRow}
              onClick={() => {
                soundManager.playButtonsound();
                onNavigate('mapInfo', {
                  map: {
                    mapsetId: item.bid, songName: item.bt, artistName: item.ba,
                    backgroundImageUrl: item.backgroundImageUrl, isOnline: true
                  } as NavigationParams['map']
                });
              }}
            >
              <div className={styles.mostPlayedRank}>#{index + 1}</div>
              <div className={styles.mostPlayedInfo}>
                <div className={styles.mostPlayedTitle}>
                  {item.bt || 'Unknown Song'}
                </div>
                <div className={styles.mostPlayedDetails}>
                  {item.ba || 'Unknown Artist'} • {item.diff || 'Unknown'}
                </div>
              </div>
              <div className={styles.mostPlayedCount}>
                <div className={styles.mostPlayedNumber}>{item.playCount}</div>
                <div className={styles.mostPlayedLabel}>plays</div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className={styles.noData}>No play history</div>
      )}
    </div>
  );
}
