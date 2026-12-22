import Flag from '../../shared/Flag';
import RegionSelector from '../../shared/RegionSelector';
import { Icon } from '../../shared/Icon';
import { getCountryName, getSubdivisionName } from '../../../lib/utils/locations';
import { formatLongDate } from '../../../lib/utils/ui/dateFormat';
import styles from './ProfileUserDetails.module.css';
import type { Dispatch, SetStateAction } from 'react';
import type { UserProfile } from '../../../core/query/profile';

interface ProfileUserDetailsProps {
  profileData: Pick<UserProfile, 'username' | 'country' | 'region' | 'createdAt'> | null | undefined;
  isOwnProfile: boolean;
  isEditingRegion: boolean;
  setIsEditingRegion: Dispatch<SetStateAction<boolean>>;
  savingRegion: boolean;
  onRegionChange: (region: string) => void;
}

// The player's name, country and region (which you can edit on your own profile), and when they joined
export default function ProfileUserDetails({
  profileData, isOwnProfile, isEditingRegion, setIsEditingRegion, savingRegion,
  onRegionChange
}: ProfileUserDetailsProps) {
  return (
    <div className={styles.userDetails}>
      <h1 className={styles.username}>{profileData?.username || 'Player'}</h1>
      <div className={styles.userMeta}>
        <span className={styles.country}>
          <Flag countryCode={profileData?.country} size="small" />
          {' '}
          {getCountryName(profileData?.country) || 'Earth'}
        </span>
        {profileData?.region && (
          <span className={styles.region}>
            <Flag regionCode={profileData.region} size="small" />
            {' '}
            {getSubdivisionName(profileData.region) || profileData.region}
          </span>
        )}
        {isOwnProfile && profileData?.country && profileData.country !== 'XX' && (
          isEditingRegion ? (
            <RegionSelector
              countryCode={profileData?.country}
              value={profileData?.region || ''}
              onChange={onRegionChange}
              disabled={savingRegion}
              className={styles.regionSelect}
              onClose={() => setIsEditingRegion(false)}
            />
          ) : (
            <button
              className={styles.editRegionButton}
              onClick={() => setIsEditingRegion(true)}
              title="Change region"
            >
              <Icon name="chevron-down" size={14} />
            </button>
          )
        )}
      </div>
      <div className={styles.joinDate}>
        Joined {formatLongDate(profileData?.createdAt) || 'Recently'}
      </div>
    </div>
  );
}
