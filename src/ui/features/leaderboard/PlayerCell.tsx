import { audioManager } from '../../../core/managers/audioManager';
import Avatar from '../../shared/Avatar';
import styles from './LeaderboardTable.module.css';
import type { MouseEvent } from 'react';
import type { SessionUser } from '../../../core/services/auth';

// The signed-in player, whose own rows show their current avatar
export type CellUser = Pick<SessionUser, 'uid' | 'profilePictureUrl'>;

interface PlayerCellProps {
  userId: string;
  username: string;
  profilePictureUrl: string | null | undefined;
  user: CellUser | null | undefined;
  onOpenProfile: (userId: string) => void;
}

const INITIAL_STYLE = {
  color: 'white',
  fontSize: '18px',
  fontWeight: 'bold'
};

// Stops the click so a top play row's own click doesn't also fire
function PlayerCell({ userId, username, profilePictureUrl, user, onOpenProfile }: PlayerCellProps) {
  const open = (e: MouseEvent) => {
    e.stopPropagation();
    audioManager.playButtonsound();
    onOpenProfile(userId);
  };

  return (
    <div className={styles.playerInfo}>
      <Avatar
        src={(user?.uid === userId && user?.profilePictureUrl) || profilePictureUrl}
        name={username}
        alt="Profile picture"
        imgClassName={styles.profilePic}
        fallbackClassName={styles.profilePic}
        fallbackStyle={INITIAL_STYLE}
        onClick={open}
      />
      <div
        className={styles.username}
        onClick={open}
        style={{ cursor: 'pointer' }}
      >
        {username}
      </div>
    </div>
  );
}

export default PlayerCell;
