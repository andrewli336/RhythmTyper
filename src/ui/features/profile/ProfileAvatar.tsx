import Avatar from '../../shared/Avatar';
import styles from './ProfileAvatar.module.css';
import type { UserProfile } from '../../../core/query/profile';
import type { UseProfileMediaResult } from '../../../hooks/profile/useProfileMedia';

interface ProfileAvatarProps {
  profileData: Pick<UserProfile, 'profilePictureUrl' | 'username'> | null | undefined;
  user: { profilePictureUrl?: string | null } | null | undefined;
  isOwnProfile: boolean;
  displayUserId: string | null | undefined;
  previewImage: string | null;
  uploadingPicture: boolean;
  handleProfilePictureChange: UseProfileMediaResult['handleProfilePictureChange'];
}

// The profile picture, plus the upload button if it's your own profile
export default function ProfileAvatar({
  profileData, user, isOwnProfile, displayUserId, previewImage, uploadingPicture,
  handleProfilePictureChange
}: ProfileAvatarProps) {
  return (
    <div className={styles.avatarContainer}>
      {/* While a new picture is uploading, show its preview instead */}
      <Avatar
        src={previewImage || profileData?.profilePictureUrl || (isOwnProfile && user?.profilePictureUrl) || null}
        name={profileData?.username}
        colorSeed={profileData?.username || displayUserId}
        alt={previewImage ? 'Profile Preview' : 'Profile'}
        imgClassName={styles.avatarImage}
        fallbackClassName={styles.avatar}
      />

      {/* The loading overlay MUST come after the image so it's on top */}
      {uploadingPicture && (
        <div className={styles.uploadingOverlay}>
          <div className={styles.uploadingSpinner}>Uploading...</div>
        </div>
      )}

      {isOwnProfile && (
        <>
          <label
            htmlFor="profile-upload"
            className={styles.avatarUploadButton}
            style={{
              opacity: uploadingPicture ? 0.5 : 1,
              cursor: uploadingPicture ? 'not-allowed' : 'pointer'
            }}
          >
            📷
          </label>
          <input
            id="profile-upload"
            type="file"
            accept="image/*"
            onChange={handleProfilePictureChange}
            style={{ display: 'none' }}
            disabled={uploadingPicture}
          />
        </>
      )}
    </div>
  );
}
