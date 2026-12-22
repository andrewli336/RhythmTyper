import type { MouseEventHandler, ReactNode } from 'react';
import styles from './MapLeaderboard.module.css';

interface ScoreRowProps {
  rank: number;
  username: ReactNode;
  timeAgo?: ReactNode;
  score: ReactNode;
  accuracy?: ReactNode;
  combo?: ReactNode;
  mods?: readonly string[] | null;
  pp?: ReactNode;
  onClick?: MouseEventHandler<HTMLDivElement>;
}

function ScoreRow({ rank, username, timeAgo, score, accuracy, combo, mods, pp, onClick }: ScoreRowProps) {
  let rankClass = styles.rankNormal;
  if (rank === 1) rankClass = styles.rank1;
  else if (rank === 2) rankClass = styles.rank2;
  else if (rank === 3) rankClass = styles.rank3;

  return (
    <div className={styles.entry} onClick={onClick}>
      <div className={`${styles.rank} ${rankClass}`}>#{rank}</div>
      <div className={styles.playerInfo}>
        <div className={styles.username}>{username}</div>
        {timeAgo && <div className={styles.playTime}>{timeAgo}</div>}
      </div>
      <div className={styles.scoreInfo}>
        <div className={styles.score}>{score}</div>
        {accuracy && <div className={styles.accuracy}>{accuracy}</div>}
      </div>
      <div className={styles.comboAndMods}>
        {combo && <div className={styles.combo}>{combo}</div>}
        {mods && mods.length > 0 && (
          <div className={styles.mods}>
            {mods.map(mod => (
              <span key={mod} className={styles.modChip}>{mod}</span>
            ))}
          </div>
        )}
      </div>
      {pp && <div className={styles.pp}>{pp}</div>}
    </div>
  );
}

export default ScoreRow;
