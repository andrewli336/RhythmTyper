import styles from './profileTabs.module.css';
import PlayCard from './PlayCard';
import type { ReactNode } from 'react';
import type { ScoreCardNavigation } from './profileHelpers';
import type { ProfilePlay } from '../../../core/query/profile';

interface PlaysTabProps {
  title: ReactNode;
  plays: readonly ProfilePlay[] | undefined;
  // Number the cards and show the weighted pp for each one (top plays)
  ranked?: boolean;
  emptyMessage: string;
  nav: ScoreCardNavigation;
}

// A tab that's just one list of play cards (top plays, recent plays)
export default function PlaysTab({ title, plays, ranked = false, emptyMessage, nav }: PlaysTabProps) {
  return (
    <div className={styles.tabContent}>
      <h3 className={styles.sectionTitle}>{title}</h3>
      <div className={styles.playsContainer}>
        {plays?.length ? plays.map((play, index) => (
          <PlayCard
            key={play.sid}
            play={play}
            styles={styles}
            rankLabel={ranked ? `#${index + 1}` : undefined}
            weightIndex={ranked ? index : undefined}
            nav={nav}
          />
        )) : <div className={styles.emptyMessage}>{emptyMessage}</div>}
      </div>
    </div>
  );
}
