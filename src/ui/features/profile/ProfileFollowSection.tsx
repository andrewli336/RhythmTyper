import { formatNumber } from '../../../lib/utils/ui/formatStats';
import { Icon } from '../../shared/Icon';
import UserListContextMenu from '../../shared/UserListContextMenu';
import styles from './ProfileFollowSection.module.css';
import type { MouseEvent, RefObject } from 'react';
import type { UserProfile } from '../../../core/query/profile';
import type { AnchoredMenuPosition } from '../../../hooks/useAnchoredMenu';
import type { FollowersCursor, FollowersPage } from '../../../core/query/profile';
import type { NavigateTo } from '../../../hooks/navigation/useNavigation';

interface ProfileFollowSectionProps {
  profileData: Pick<UserProfile, 'followerCount'> | null | undefined;
  user: unknown;
  isOwnProfile: boolean;
  anchorRef: RefObject<HTMLDivElement | null>;
  isFollowing: boolean;
  followLoading: boolean;
  onToggleFollow: () => void;
  onFollowersContextMenu: (e: MouseEvent) => void;
  followersMenu: AnchoredMenuPosition | null;
  fetchFollowersPage: (cursor: FollowersCursor | null) => Promise<FollowersPage>;
  onCloseFollowersMenu: () => void;
  onNavigate: NavigateTo;
}

// The follow heart and follower count, plus the followers menu that opens from them
export default function ProfileFollowSection({
  profileData, user, isOwnProfile, anchorRef, isFollowing, followLoading, onToggleFollow,
  onFollowersContextMenu, followersMenu, fetchFollowersPage, onCloseFollowersMenu,
  onNavigate
}: ProfileFollowSectionProps) {
  return (
    <div className={styles.followSection} ref={anchorRef}>
      <div className={styles.followerDisplay}>
        {!isOwnProfile && user ? (
          <button
            className={styles.followHeartButton}
            onClick={onToggleFollow}
            onContextMenu={onFollowersContextMenu}
            disabled={followLoading}
            style={{
              color: isFollowing ? '#ef4444' : '#9ca3af',
              opacity: followLoading ? 0.5 : 1,
              cursor: followLoading ? 'not-allowed' : 'pointer'
            }}
          >
            <Icon name="heart" size={22} />
          </button>
        ) : (
          <span
            className={styles.followHeartButton}
            onContextMenu={onFollowersContextMenu}
            style={{ color: '#ef4444', cursor: 'default', display: 'inline-flex' }}
          ><Icon name="heart" size={22} /></span>
        )}
        {/* Tapping the count opens the same list, since touch has no right-click */}
        <button
          type="button"
          className={styles.followerInfo}
          onClick={onFollowersContextMenu}
          title="Show followers"
        >
          <div className={styles.followerNumber}>{formatNumber(profileData?.followerCount || 0)}</div>
        </button>
      </div>
      {followersMenu && (
        <UserListContextMenu
          x={followersMenu.x}
          y={followersMenu.y}
          title="Followed by"
          emptyText="No followers"
          fetchPage={fetchFollowersPage}
          onSelectUser={(u: { uid: string }) => onNavigate('profile', { userId: u.uid })}
          onClose={onCloseFollowersMenu}
          positionMode="absolute"
          scaled={false}
        />
      )}
    </div>
  );
}
