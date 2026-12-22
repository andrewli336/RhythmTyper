import styles from './profileTabs.module.css';
import ProfileMapCard from './ProfileMapCard';
import type { RemoteMap } from '../../../core/systems/maps/mapLoader';
import { MAP_STATUS } from '../../../../shared/mapStatus';
import type { NavigateTo } from '../../../hooks/navigation/useNavigation';

interface SectionProps {
  title: string;
  maps: readonly RemoteMap[];
  onNavigate: NavigateTo;
}

interface MappedTabProps {
  mappedMaps: readonly RemoteMap[];
  loadingMapped: boolean;
  nominatedMaps?: readonly RemoteMap[];
  loadingNominations: boolean;
  onNavigate: NavigateTo;
}

// Doesn't render anything if the bucket is empty
function Section({ title, maps, onNavigate }: SectionProps) {
  if (maps.length === 0) return null;
  return (
    <div className={styles.mappedMapSection}>
      <h4 className={styles.mappedSubSectionTitle}>{title} ({maps.length})</h4>
      <div className={styles.mappedMapsList}>
        {maps.map((map) => (
          <ProfileMapCard key={map.mapsetId} map={map} onNavigate={onNavigate} />
        ))}
      </div>
    </div>
  );
}

export default function MappedTab({
  mappedMaps, loadingMapped, nominatedMaps = [], loadingNominations, onNavigate
}: MappedTabProps) {
  // Anything that isn't ranked or loved (qualified, custom, unranked) goes under Unranked
  const rankedMaps = mappedMaps.filter(b => b.status === MAP_STATUS.RANKED);
  const lovedMaps = mappedMaps.filter(b => b.status === MAP_STATUS.LOVED);
  const unrankedMaps = mappedMaps.filter(
    b => !([MAP_STATUS.RANKED, MAP_STATUS.LOVED] as string[]).includes(b.status));

  return (
    <div className={styles.tabContent}>
      <h3 className={styles.sectionTitle}>Maps ({mappedMaps.length})</h3>
      {loadingMapped ? (
        <div className={styles.loading}>Loading maps...</div>
      ) : mappedMaps.length > 0 ? (
        <>
          <Section title="Ranked" maps={rankedMaps} onNavigate={onNavigate} />
          <Section title="Loved" maps={lovedMaps} onNavigate={onNavigate} />
          <Section title="Unranked" maps={unrankedMaps} onNavigate={onNavigate} />
        </>
      ) : (
        <div className={styles.noData}>No maps yet</div>
      )}

      {loadingNominations ? (
        <div className={styles.loading}>Loading nominations...</div>
      ) : (
        <Section title="Nominations" maps={nominatedMaps} onNavigate={onNavigate} />
      )}
    </div>
  );
}
