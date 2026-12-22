import type { ReactNode } from 'react';
import Flag from './Flag';
import Avatar from './Avatar';
import { s } from '../uiScaling';
import styles from './PlayerRow.module.css';
import { trustedAvatarUrl } from '../../lib/utils/trustedUrls';

// dataUid is how the multiplayer host's menu tells which row was clicked
interface PlayerRowProps {
  username: string | null | undefined;
  country?: string | null;
  globalRank?: number | null;
  profilePictureUrl?: string | null;
  dataUid?: string;
  subline?: ReactNode;
  badge?: ReactNode;
  rightExtra?: ReactNode;
  compact?: boolean;
}

function PlayerRow({ username, country, globalRank, profilePictureUrl, dataUid, subline, badge, rightExtra, compact = false }: PlayerRowProps) {
  const avatarUrl = trustedAvatarUrl(profilePictureUrl);
  const SZ = compact
    ? { avatar: 26, initial: 12, gap: 8, padY: 3, padX: 4, name: 14, rank: 12 }
    : { avatar: 34, initial: 15, gap: 10, padY: 8, padX: 6, name: 16, rank: 14 };
  return (
    <div
      data-uid={dataUid}
      className={`${styles.playerRow} ${styles.playerRowHover}`}
      style={{ gap: s(SZ.gap), padding: `${s(SZ.padY)}px ${s(SZ.padX)}px`, borderRadius: s(4) }}
    >
      <Avatar
        src={avatarUrl}
        name={username}
        imgClassName={styles.playerAvatar}
        fallbackClassName={styles.playerAvatarFallback}
        style={{ width: s(SZ.avatar), height: s(SZ.avatar) }}
        fallbackStyle={{ fontSize: s(SZ.initial) }}
      />
      <Flag countryCode={country} size="small" />
      <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <span className={styles.playerName} style={{ fontSize: s(SZ.name) }}>{username}</span>
        {subline}
      </div>
      {badge}
      <span className={styles.playerRight} style={{ gap: s(SZ.gap) }}>
        {globalRank! > 0 && <span className={styles.playerRank} style={{ fontSize: s(SZ.rank) }}>#{globalRank!.toLocaleString()}</span>}
        {rightExtra}
      </span>
    </div>
  );
}

export default PlayerRow;
