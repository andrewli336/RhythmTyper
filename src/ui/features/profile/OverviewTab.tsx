import { useState } from "react";
import { soundManager } from "../../../core/managers/soundManager";
import { formatAccuracy, formatPlayTime, formatNumber } from "../../../lib/utils/ui/formatStats";
import { getGradeColor } from "../../../constants/uiConstants";
import { formatRelativeTime } from "../../../lib/utils/ui/relativeTime";
import PlayCard from './PlayCard';
import tabStyles from './profileTabs.module.css';
import ownStyles from './OverviewTab.module.css';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import type { NavigationParams } from '../../../core/navigation/navigationStack';
import type { ScoreCardNavigation } from './profileHelpers';
import type { ProfileActivity, ProfilePlay, UserProfile } from '../../../core/query/profile';
import type { UseProfileMediaResult } from '../../../hooks/profile/useProfileMedia';

const styles = { ...tabStyles, ...ownStyles };

interface OverviewTabProps {
  scoreNav: ScoreCardNavigation;
  profileData: Pick<UserProfile,
    'totalPP' | 'playCount' | 'playTime' | 'accuracy' | 'rankedScore' | 'grades' | 'pinnedPlays' | 'topPlays' | 'username'> | null | undefined;
  setActiveTab: Dispatch<SetStateAction<string>>;
  firstPlaceScores: readonly ProfilePlay[];
  firstPlaceScoresLoading: boolean;
  recentActivity: readonly ProfileActivity[];
  isOwnProfile: boolean;
  isEditingDescription: boolean;
  setIsEditingDescription: UseProfileMediaResult['setIsEditingDescription'];
  profileDescription: string;
  tempDescription: string;
  setTempDescription: UseProfileMediaResult['setTempDescription'];
  handleDescriptionSave: UseProfileMediaResult['handleDescriptionSave'];
}

export default function OverviewTab({
  profileData, setActiveTab, scoreNav, firstPlaceScores, firstPlaceScoresLoading,
  recentActivity, isOwnProfile, isEditingDescription, setIsEditingDescription,
  profileDescription, tempDescription, setTempDescription, handleDescriptionSave
}: OverviewTabProps) {
  const [showTiedScores, setShowTiedScores] = useState(false);

  const displayedFirstPlaces = showTiedScores
    ? firstPlaceScores
    : firstPlaceScores.filter(s => !s.isTiedFor1st);

  const tiedFirstPlaces = firstPlaceScores.filter(s => s.isTiedFor1st).length;
  const totalPP = profileData?.totalPP ?? 0;
  const pinnedPlays = profileData?.pinnedPlays ?? [];

  return (
    <div className={styles.tabContent}>
      <div className={styles.descriptionSectionTab}>
        <h3 className={styles.sectionTitle}>Description</h3>
        {isEditingDescription ? (
          <div className={styles.descriptionEditContainer}>
            <textarea
              value={tempDescription}
              onChange={(e) => setTempDescription(e.target.value.slice(0, 256))}
              placeholder="Enter profile description"
              className={styles.descriptionTextarea}
              maxLength={256}
            />
            <div className={styles.descriptionActions}>
              <span className={styles.charCount}>{tempDescription.length}/256</span>
              <button
                onClick={() => {
                  setIsEditingDescription(false);
                  setTempDescription(profileDescription);
                }}
                className={styles.cancelButton}
              >
                Cancel
              </button>
              <button
                onClick={handleDescriptionSave}
                className={styles.saveButton}
              >
                Save
              </button>
            </div>
          </div>
        ) : (
          <div className={styles.descriptionDisplay}>
            <p className={styles.descriptionText}>
              {profileDescription || (isOwnProfile ? 'Click Edit to add a description...' : 'No description')}
            </p>
            {isOwnProfile && (
              <button
                onClick={() => {
                  setIsEditingDescription(true);
                  setTempDescription(profileDescription);
                }}
                className={styles.editButton}
              >
                Edit
              </button>
            )}
          </div>
        )}
      </div>

      <div className={styles.statsSection}>
        <h3 className={styles.sectionTitle}>Statistics</h3>
        <div className={styles.statsGrid}>
          <div className={styles.statCard}>
            <div className={styles.statLabel}>Performance</div>
            <div className={styles.statValue}>{totalPP > 0 ? `${formatNumber(Math.round(totalPP))}pp` : '0pp'}</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statLabel}>Play count</div>
            <div className={styles.statValue}>{formatNumber(profileData?.playCount)}</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statLabel}>Play time</div>
            <div className={styles.statValue}>{formatPlayTime(profileData?.playTime)}</div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statLabel}>Average accuracy</div>
            <div className={styles.statValue}>
              {(profileData?.playCount ?? 0) > 0
                ? (profileData?.accuracy ? formatAccuracy(profileData.accuracy) : '0.00%')
                : '100.00%'}
            </div>
          </div>
          <div className={styles.statCard}>
            <div className={styles.statLabel}>Ranked score</div>
            <div className={styles.statValue}>{formatNumber(profileData?.rankedScore)}</div>
          </div>
        </div>
      </div>

      <div className={styles.gradesSection}>
        <h3 className={styles.sectionTitle}>Grades</h3>
        <div className={styles.gradesGrid}>
          {['ss', 's', 'a', 'b', 'c', 'd'].map(grade => (
            <div key={grade} className={styles.gradeCard}>
              <div className={styles.gradeIcon} style={{ color: getGradeColor(grade.toUpperCase()) }}>
                {grade.toUpperCase()}
              </div>
              <div className={styles.gradeCount}>{profileData?.grades?.[grade]}</div>
            </div>
          ))}
        </div>
      </div>

      {/* These get pinned from the score details page */}
      {pinnedPlays.length > 0 && (
        <div className={styles.pinnedSection}>
          <div className={styles.sectionHeader}>
            <h3 className={styles.sectionTitle}>Pinned scores</h3>
          </div>
          {pinnedPlays.map(play => (
            <PlayCard
              key={play.sid}
              play={play}
              styles={styles}
              padded
              titleClickSound
              nav={scoreNav}
            />
          ))}
        </div>
      )}

      {profileData?.topPlays && profileData.topPlays.length > 0 && (
        <div className={styles.topPlaysSection}>
          <div className={styles.sectionHeader}>
            <h3 className={styles.sectionTitle}>Top plays: {Math.min(profileData.topPlays.length, 100)}</h3>
            <button
              className={styles.viewAllButton}
              onClick={() => setActiveTab('ranks')}
            >
              View all →
            </button>
          </div>
          {profileData.topPlays.slice(0, 5).map((play, index) => (
            <PlayCard
              key={play.sid}
              play={play}
              styles={styles}
              rankLabel={`#${index + 1}`}
              padded
              titleClickSound
              weightIndex={index}
              nav={scoreNav}
            />
          ))}
        </div>
      )}

      {recentActivity && recentActivity.length > 0 && (
      <div className={styles.topPlaysSection}>
        <h3 className={styles.sectionTitle}>Recent</h3>
          <div className={styles.playsContainer}>
            {recentActivity.map((activity, index) => {
              const diffDisplay = activity.difficultyName ? ` [${activity.difficultyName}]` : '';
              const mapperDisplay = activity.mapper ? ` by ${activity.mapper}` : '';
              const mapName = <strong
                onMouseEnter={(e) => { (e.target as HTMLElement).style.color = 'var(--accent-primary)'; (e.target as HTMLElement).style.textDecoration = 'underline'; }}
                onMouseLeave={(e) => { (e.target as HTMLElement).style.color = 'inherit'; (e.target as HTMLElement).style.textDecoration = 'none'; }}
              >{activity.mapArtist || 'Unknown'} - {activity.mapTitle || 'Unknown'}{diffDisplay}</strong>;

              let text: ReactNode;
              switch (activity.type) {
                case 'achieved_first_place':
                  text = <>achieved rank #1 on {mapName}</>;
                  break;
                case 'lost_first_place':
                  text = <>has lost first place on {mapName}</>;
                  break;
                case 'map_submitted':
                  text = <>has submitted {mapName}</>;
                  break;
                case 'map_updated':
                  text = <>has updated {mapName}</>;
                  break;
                case 'map_qualified':
                  text = <>{mapName}{mapperDisplay} has been qualified!</>;
                  break;
                case 'map_ranked':
                  text = <>{mapName}{mapperDisplay} has been ranked!</>;
                  break;
                case 'map_deleted':
                  text = <>has deleted {mapName}</>;
                  break;
                default:
                  text = <>unknown activity</>;
              }

              return (
                <div
                  key={`${activity.type}-${activity.mapId}-${index}`}
                  className={styles.playCard}
                  style={{ padding: '0.75rem', cursor: activity.mapId ? 'pointer' : 'default' }}
                  onClick={() => {
                    if (activity.mapId) {
                      soundManager.playButtonsound();
                      scoreNav.onNavigate('mapInfo', {
                        map: {
                          mapsetId: activity.mapId, songName: activity.mapTitle,
                          artistName: activity.mapArtist
                        } as NavigationParams['map']
                      });
                    }
                  }}
                >
                  <div className={styles.playInfo} style={{ flex: 1 }}>
                    <div className={styles.songName} style={{ fontSize: '0.9rem' }}>
                      {profileData?.username || 'User'} {text}
                    </div>
                  </div>
                  <div className={styles.playDate} style={{ whiteSpace: 'nowrap', marginLeft: '1rem' }}>
                    {activity.timestamp ? formatRelativeTime(activity.timestamp) : 'Recently'}
                  </div>
                </div>
              );
            })}
          </div>
      </div>
      )}

      <div className={styles.firstPlaceSection}>
        <h3 className={styles.sectionTitle}>
          First place ranks: {displayedFirstPlaces.length}
          {tiedFirstPlaces > 0 && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', fontSize: '0.85rem', marginLeft: '1rem', fontWeight: 'normal' }}>
              <input
                type="checkbox"
                checked={showTiedScores}
                onChange={() => setShowTiedScores(!showTiedScores)}
                style={{ cursor: 'pointer', margin: 0 }}
              />
              Show tied scores
            </label>
          )}
        </h3>
        {firstPlaceScoresLoading ? (
          <div className={styles.loading}>Loading first place scores...</div>
        ) : displayedFirstPlaces.length > 0 ? (
          <div className={styles.playsContainer}>
            {displayedFirstPlaces.map((score) => (
              <PlayCard
                key={score.sid}
                play={score}
                styles={styles}
                rankLabel={score.isTiedFor1st ? '#1=' : '#1'}
                padded
                titleClickSound
                hoverVariant="accent"
                grade={score.gr || 'A'}
                dateFallback="Recently"
                scoreValue={score.score}
                showCombo
                nav={scoreNav}
              />
            ))}
          </div>
        ) : <div className={styles.noData}>No first place ranks</div>}
      </div>
    </div>
  );
}
