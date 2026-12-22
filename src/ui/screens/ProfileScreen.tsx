import { memo, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { soundManager } from "../../core/managers/soundManager";
import styles from '../features/profile/ProfileScreen.module.css';
import bannerStyles from '../features/profile/ProfileBanner.module.css';
import tabStyles from '../features/profile/profileTabs.module.css';
import ProfileAvatar from '../features/profile/ProfileAvatar';
import ProfileUserDetails from '../features/profile/ProfileUserDetails';
import ProfileFollowSection from '../features/profile/ProfileFollowSection';
import ProfileRankCards from '../features/profile/ProfileRankCards';
import OverviewTab from '../features/profile/OverviewTab';
import PlaysTab from '../features/profile/PlaysTab';
import ChartsTab from '../features/profile/ChartsTab';
import FavoritesTab from '../features/profile/FavoritesTab';
import MostPlayedTab from '../features/profile/MostPlayedTab';
import MappedTab from '../features/profile/MappedTab';

import { useAnchoredMenu } from '../../hooks/useAnchoredMenu';
import { useProfileData } from '../../hooks/profile/useProfileData';
import { useProfileMedia } from '../../hooks/profile/useProfileMedia';
import { useProfileTabs } from '../../hooks/profile/useProfileTabs';
import { useProfileState } from '../../hooks/profile/useProfileState';
import { useProfileActions } from '../../hooks/profile/useProfileActions';
import { rankingsTarget } from '../features/leaderboard/rankingsTarget';
import { userFirstPlacesQuery, userFollowersQuery } from '../../core/query/profile';
import type { ComponentProps, MouseEvent } from 'react';
import type { SessionUser } from '../../core/services/auth';
import type { ProfilePlay } from '../../core/query/profile';
import type { NavigateTo, GoBack } from '../../hooks/navigation/useNavigation';
import type { OnUserDataLoaded } from '../../hooks/profile/useProfileData';

interface ProfileScreenProps {
  onNavigate: NavigateTo;
  goBack: GoBack;
  user: SessionUser | null;
  targetUserId?: string;
  onUserDataLoaded?: OnUserDataLoaded;
}

const NO_PLAYS: ProfilePlay[] = [];

const PROFILE_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'ranks', label: 'Top plays' },
  { id: 'recent', label: 'Recent' },
  { id: 'charts', label: 'Charts' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'mostPlayed', label: 'Most Played' },
  { id: 'mapped', label: 'Maps' },
];

function ProfileScreen({ onNavigate, goBack, user, targetUserId, onUserDataLoaded }: ProfileScreenProps) {
  const displayUserId = targetUserId || user?.uid;

  const isOwnProfile = !targetUserId || targetUserId === user?.uid;
  const queryClient = useQueryClient();

  const { activeTab, setActiveTab, handleTabChange, handleBack, scoreNav } = useProfileState({ goBack, displayUserId, onNavigate });

  const { profileData, loading, error, countryRank, setProfileData } = useProfileData(
    displayUserId, user, onUserDataLoaded
  );

  // The rank and pp cards open the page this player is on, scrolled to their row
  const openGlobalRanking = () => {
    soundManager.playButtonsound();
    onNavigate('leaderboards', rankingsTarget({ rank: profileData?.globalRank, userId: displayUserId }));
  };

  const {
    uploadingPicture, previewImage, isEditingDescription, profileDescription,
    tempDescription, setIsEditingDescription, setTempDescription,
    handleProfilePictureChange, handleDescriptionSave
  } = useProfileMedia(displayUserId as string, user, profileData, setProfileData);

  const {
    mappedMaps, loadingMapped, nominatedMaps, loadingNominations, chartData,
    loadingCharts, favoriteMaps, loadingFavorites, mostPlayedMaps, loadingMostPlayed
  } = useProfileTabs(displayUserId, activeTab);

  // The overview's first place plays, loaded with the profile
  // If they fail to load, none are shown
  const firstPlaces = useQuery(userFirstPlacesQuery(displayUserId));

  const {
    isFollowing, followLoading, toggleFollow,
    isEditingRegion, setIsEditingRegion, savingRegion, handleRegionChange
  } = useProfileActions(displayUserId as string, user, profileData, setProfileData);

  // The followers menu, attached to the follow section
  // It opens by right-clicking the heart or tapping the count
  const { menu: followersMenu, anchorRef: followSectionRef, openAt: openFollowersMenu, close: closeFollowersMenu } = useAnchoredMenu<HTMLDivElement>();

  const handleFollowersContextMenu = useCallback((e: MouseEvent) => {
    e.preventDefault();
    if (!displayUserId) return;
    openFollowersMenu(e);
  }, [displayUserId, openFollowersMenu]);

  const fetchFollowersPage = useCallback<ComponentProps<typeof ProfileFollowSection>['fetchFollowersPage']>(
    (cursor) => queryClient.fetchQuery(userFollowersQuery(displayUserId, cursor)),
    [queryClient, displayUserId]
  );

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={tabStyles.loading}>Loading profile data...</div>
      </div>
    );
  }

  if (error || !profileData) {
    return (
      <div className={styles.container}>
        <div className={styles.error}>{error ? `Error: ${error}` : 'Profile not found'}</div>
        <button className={styles.backButton} onClick={handleBack}>Back</button>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <button className={styles.backButton} onClick={handleBack}>← Back</button>
      </div>

      <div className={bannerStyles.profileBanner}>
        <div className={bannerStyles.profileInfo}>
          <ProfileAvatar
            profileData={profileData}
            user={user}
            isOwnProfile={isOwnProfile}
            displayUserId={displayUserId}
            previewImage={previewImage}
            uploadingPicture={uploadingPicture}
            handleProfilePictureChange={handleProfilePictureChange}
          />
          <ProfileUserDetails
            profileData={profileData}
            isOwnProfile={isOwnProfile}
            isEditingRegion={isEditingRegion}
            setIsEditingRegion={setIsEditingRegion}
            savingRegion={savingRegion}
            onRegionChange={handleRegionChange}
          />

          <ProfileFollowSection
            profileData={profileData}
            user={user}
            isOwnProfile={isOwnProfile}
            anchorRef={followSectionRef}
            isFollowing={isFollowing}
            followLoading={followLoading}
            onToggleFollow={toggleFollow}
            onFollowersContextMenu={handleFollowersContextMenu}
            followersMenu={followersMenu}
            fetchFollowersPage={fetchFollowersPage}
            onCloseFollowersMenu={closeFollowersMenu}
            onNavigate={onNavigate}
          />

          <ProfileRankCards
            profileData={profileData}
            countryRank={countryRank}
            displayUserId={displayUserId}
            onNavigate={onNavigate}
            openGlobalRanking={openGlobalRanking}
          />
        </div>
      </div>

      <div className={styles.tabs}>
        {PROFILE_TABS.map(({ id, label }) => (
          <button
            key={id}
            className={`${styles.tab} ${activeTab === id ? styles.activeTab : ''}`}
            onClick={() => handleTabChange(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className={styles.content}>
        {activeTab === 'overview' && (
          <OverviewTab
            profileData={profileData}
            setActiveTab={setActiveTab}
            scoreNav={scoreNav}
            firstPlaceScores={firstPlaces.data ?? NO_PLAYS}
            firstPlaceScoresLoading={firstPlaces.isLoading}
            recentActivity={profileData.recentActivity || []}
            isOwnProfile={isOwnProfile}
            isEditingDescription={isEditingDescription}
            setIsEditingDescription={setIsEditingDescription}
            profileDescription={profileDescription}
            tempDescription={tempDescription}
            setTempDescription={setTempDescription}
            handleDescriptionSave={handleDescriptionSave}
          />
        )}
        {activeTab === 'ranks' && (
          <PlaysTab
            title={`Top Plays: ${Math.min(profileData.topPlays?.length ?? 0, 100)}`}
            plays={profileData.topPlays}
            ranked
            emptyMessage="No plays"
            nav={scoreNav}
          />
        )}
        {activeTab === 'recent' && (
          <PlaysTab
            title="Recent Plays"
            plays={profileData.recentPlays}
            emptyMessage="No recent plays. Start playing to see your activity!"
            nav={scoreNav}
          />
        )}
        {activeTab === 'charts' && (
          <ChartsTab
            profileData={profileData}
            loadingCharts={loadingCharts}
            chartData={chartData}
          />
        )}
        {activeTab === 'favorites' && (
          <FavoritesTab
            favoriteMaps={favoriteMaps}
            loadingFavorites={loadingFavorites}
            onNavigate={onNavigate}
          />
        )}
        {activeTab === 'mostPlayed' && (
          <MostPlayedTab
            mostPlayedMaps={mostPlayedMaps}
            loadingMostPlayed={loadingMostPlayed}
            onNavigate={onNavigate}
          />
        )}
        {activeTab === 'mapped' && (
          <MappedTab
            mappedMaps={mappedMaps}
            loadingMapped={loadingMapped}
            nominatedMaps={nominatedMaps}
            loadingNominations={loadingNominations}
            onNavigate={onNavigate}
          />
        )}
      </div>
    </div>
  );
}

export default memo(ProfileScreen);
