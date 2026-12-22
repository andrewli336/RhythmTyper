// The score/play card that the profile tabs share
import { soundManager } from "../../../core/managers/soundManager";
import { formatAccuracy, formatNumber } from "../../../lib/utils/ui/formatStats";
import { getGradeColor } from "../../../constants/uiConstants";
import { formatRelativeTime } from "../../../lib/utils/ui/relativeTime";
import { decodeHTMLEntities, handleScoreCardClick } from './profileHelpers';
import { ModBadges } from './ModBadges';
import type { ScoreCardNavigation } from './profileHelpers';
import type { NavigationParams } from '../../../core/navigation/navigationStack';
import type { ProfilePlay } from '../../../core/query/profile';
import { topPlayWeight } from '../../../../shared/scoring/constants';

interface PlayCardProps {
  nav: ScoreCardNavigation;
  play: ProfilePlay;
  styles: CSSModuleClasses;
  rankLabel?: string;
  padded?: boolean;
  titleClickSound?: boolean;
  hoverVariant?: 'underline' | 'accent';
  grade?: string;
  dateFallback?: string;
  scoreValue?: number;
  showCombo?: boolean;
  weightIndex?: number;
}

// weightIndex, when set, shows the weighted pp line for that top play index
export default function PlayCard({
  play,
  styles,
  rankLabel,
  padded = false,
  titleClickSound = false,
  hoverVariant = 'underline',
  grade = play.gr,
  dateFallback,
  scoreValue = play.sc,
  showCombo = false,
  weightIndex,
  nav
}: PlayCardProps) {
  return (
    <div
      className={styles.playCard}
      style={{
        ...(padded && { padding: '0.75rem' }),
        opacity: nav.navigatingToScore === play.sid ? 0.6 : 1,
        pointerEvents: nav.navigatingToScore ? 'none' : 'auto'
      }}
      onClick={(e) => handleScoreCardClick(e, play.sid, nav)}
    >
      {rankLabel != null && <div className={styles.playRank}>{rankLabel}</div>}
      <div className={styles.rankBadge} style={{ color: getGradeColor(grade) }}>
        {grade}
      </div>
      <div className={styles.playInfo}>
        <div className={styles.songName}>
          <span
            className="song-title-link"
            style={{ cursor: 'pointer' }}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              if (titleClickSound) soundManager.playButtonsound();
              nav.onNavigate('mapInfo', {
                map: {
                  mapsetId: play.bid, songName: play.bt, artistName: play.ba
                } as NavigationParams['map']
              });
            }}
            onMouseEnter={hoverVariant === 'accent'
              ? (e) => {
                  (e.target as HTMLElement).style.color = 'var(--accent-primary)';
                }
              : (e) => {
                  (e.target as HTMLElement).style.textDecoration = 'underline';
                  (e.target as HTMLElement).style.color = 'var(--accent-primary)';
                  (e.target as HTMLElement).style.cursor = 'pointer';
                }}
            onMouseLeave={hoverVariant === 'accent'
              ? (e) => {
                  (e.target as HTMLElement).style.color = '';
                }
              : (e) => {
                  (e.target as HTMLElement).style.textDecoration = 'none';
                  (e.target as HTMLElement).style.color = 'inherit';
                }}
          >
            {decodeHTMLEntities(play.bt || 'Unknown Song')}
          </span>
        </div>
        <div className={styles.playDetails}>
          {play.ba || 'Unknown Artist'} • {play.diff || 'Unknown'}
        </div>
        <div className={styles.playDate}>
          {dateFallback !== undefined
            ? (play.at ? formatRelativeTime(play.at) : dateFallback)
            : formatRelativeTime(play.at)}
        </div>
      </div>
      <div className={styles.playStats}>
        <ModBadges mods={play.mods} modSettings={play.modSettings} className={styles.playMods} />
        <div className={styles.playScore}>{formatNumber(scoreValue)}</div>
        <div className={styles.playAccuracy}>{formatAccuracy(play.acc)}</div>
        {showCombo && <div className={styles.playCombo}>{play.cb}x</div>}
        <div className={styles.playPP}>{Math.round(play.pp)}pp</div>
        {weightIndex !== undefined && (
          <div className={styles.playWeight}>
            weighted {Math.round(play.pp * topPlayWeight(weightIndex))}pp ({Math.round(topPlayWeight(weightIndex) * 100)}%)
          </div>
        )}
      </div>
    </div>
  );
}
