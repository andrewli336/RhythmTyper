import { formatNumber } from '../../../lib/utils/ui/formatStats';
import { soundManager } from '../../../core/managers/soundManager';
import { rankingsTarget } from '../leaderboard/rankingsTarget';
import styles from './ProfileRankCards.module.css';
import type { UserProfile } from '../../../core/query/profile';
import type { NavigateTo } from '../../../hooks/navigation/useNavigation';

interface ProfileRankCardsProps {
  profileData: Pick<UserProfile, 'globalRank' | 'country' | 'totalPP'> | null | undefined;
  countryRank: number | null;
  displayUserId: string | null | undefined;
  onNavigate: NavigateTo;
  openGlobalRanking: () => void;
}

// The global, country and pp cards, each opening the rankings
export default function ProfileRankCards({
  profileData, countryRank, displayUserId, onNavigate, openGlobalRanking
}: ProfileRankCardsProps) {
  return (
    <div className={styles.rankDisplay}>
      <div
        className={styles.globalRankCard}
        onClick={openGlobalRanking}
      >
        <div className={styles.rankLabel}>Global Ranking</div>
        <div className={styles.rankValue}>
          {profileData?.globalRank ? `#${formatNumber(profileData.globalRank)}` : '#-'}
        </div>
      </div>
      {profileData?.country && profileData.country !== 'XX' && (
        <div
          className={styles.globalRankCard}
          onClick={() => {
            soundManager.playButtonsound();
            onNavigate('leaderboards', rankingsTarget({
              rank: countryRank, userId: displayUserId, country: profileData.country
            }));
          }}
        >
          <div className={styles.rankLabel}>Country Ranking</div>
          <div className={styles.rankValue}>
            {countryRank ? `#${formatNumber(countryRank)}` : '#-'}
          </div>
        </div>
      )}
      <div className={styles.ppCard} onClick={openGlobalRanking}>
        <div className={styles.ppValue}>{formatNumber(Math.round(profileData?.totalPP as number))}</div>
        <div className={styles.ppLabel}>Performance Points</div>
      </div>
    </div>
  );
}
