import { Icon } from '../Icon';
import styles from '../TopBar.module.css';

// The rank and pp beside the username, animated like the rank counter
// Clicking either one opens the leaderboards
interface TopBarUserStatsProps {
  displayRank: number;
  displayPP: number | null | undefined;
  rankAnimationClass: string;
  ppAnimationClass: string;
  showPP: boolean;
  onOpenLeaderboards: () => void;
}

const TopBarUserStats = ({ displayRank, displayPP, rankAnimationClass, ppAnimationClass, showPP, onOpenLeaderboards }: TopBarUserStatsProps) => (
  <span className={styles.userStats}>
    <span
      className={`${styles.userRank} ${rankAnimationClass === 'rank-up' ? styles.improving : ''} ${rankAnimationClass === 'rank-down' ? styles.declining : ''}`}
      onClick={onOpenLeaderboards}
    >
      #{displayRank.toLocaleString()}
      {rankAnimationClass === 'rank-up' && (
        <span className={`${styles.rankIndicator}`}><Icon name="arrow-up" size="1em" /></span>
      )}
      {rankAnimationClass === 'rank-down' && (
        <span className={`${styles.rankIndicator} ${styles.down}`}><Icon name="arrow-down" size="1em" /></span>
      )}
    </span>
    {showPP && (
      <>
        <span className={styles.statSeparator}>·</span>
        <span
          className={`${styles.userPP} ${ppAnimationClass === 'pp-up' ? styles.ppUp : ''} ${ppAnimationClass === 'pp-down' ? styles.ppDown : ''}`}
          onClick={onOpenLeaderboards}
        >
          {Math.round(displayPP || 0).toLocaleString()}pp
          {ppAnimationClass === 'pp-up' && (
            <span className={`${styles.ppIndicator}`}><Icon name="arrow-up" size="1em" /></span>
          )}
          {ppAnimationClass === 'pp-down' && (
            <span className={`${styles.ppIndicator} ${styles.down}`}><Icon name="arrow-down" size="1em" /></span>
          )}
        </span>
      </>
    )}
  </span>
);

export default TopBarUserStats;
