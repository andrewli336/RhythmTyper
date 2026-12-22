import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { soundManager } from "../../core/managers/soundManager";
import { formatAccuracy, formatNumber } from "../../lib/utils/ui/formatStats";
import { getGradeColor } from "../../constants/uiConstants";
import { formatRelativeTime } from "../../lib/utils/ui/relativeTime";
import api from '../../core/services/api';
import { formatMods } from "../../core/systems/mods/modUtils";
import { downloadFile } from '../../lib/utils/downloadFile';
import { scoreQuery, scoreKey, type ScoreDetail } from '../../core/query/profile';
import styles from './ScoreDetailsScreen.module.css';
import { Icon } from '../shared/Icon';
import type { SessionUser } from '../../core/services/auth';
import type { NavigateTo, GoBack } from '../../hooks/navigation/useNavigation';
import type { NavigationParams } from '../../core/navigation/navigationStack';

interface ScoreDetailsScreenProps {
  onNavigate: NavigateTo;
  goBack: GoBack;
  scoreId?: string;
  navigationData: NavigationParams | null;
  user: SessionUser | null;
}

const JUDGMENT_CARDS = [
  ['perfect', 'Perfect', '#4ade80'],
  ['good', 'Good', '#3b82f6'],
  ['ok', 'Ok', '#f59e0b'],
  ['miss', 'Miss', '#ef4444'],
] as const;

function loadError(e: { status?: number; message?: string } | null) {
  const notFound = e?.status === 404 || /not found/i.test(e?.message || '');
  return notFound ? 'Score not found' : 'Failed to load score';
}

function ScoreDetailsScreen({ onNavigate, goBack, scoreId, navigationData, user }: ScoreDetailsScreenProps) {
  const queryClient = useQueryClient();
  const scoreQ = useQuery(scoreQuery(scoreId));
  // Only null while loading or after an error, and both of those return before the page draws
  const score = scoreQ.data!;
  const loading = Boolean(scoreId) && scoreQ.isPending;
  const error = !scoreId ? 'No score ID provided' : scoreQ.isError ? loadError(scoreQ.error) : null;
  const pinned = !!score?.isPinned;
  const [downloadingReplay, setDownloadingReplay] = useState(false);
  const [pinning, setPinning] = useState(false);

  // The replay is only fetched on click, so just viewing the page doesn't read from storage
  // The route takes the shortId, even though it's named :scoreId
  const handleDownloadReplay = async () => {
    if (!score?.hasReplay || !score.shortId) return;

    setDownloadingReplay(true);
    try {
      const { replay } = await api.get(`/v2/score/${score.shortId}/replay`) as { replay: unknown };
      const replayJson = JSON.stringify(replay, null, 2);
      const blob = new Blob([replayJson], { type: 'application/json' });
      downloadFile(blob, `replay_${score.shortId}_${score.mapId}.json`);
    } catch {
      alert('Failed to download replay');
    } finally {
      setDownloadingReplay(false);
    }
  };

  // Pinning sets the value outright, so the page can show the new state without a refetch
  const handleTogglePin = async () => {
    setPinning(true);
    try {
      await api.setScorePinned(score.scoreId, !pinned);
      queryClient.setQueryData<ScoreDetail>(scoreKey(scoreId), (prev) => prev && ({ ...prev, isPinned: !pinned }));
    } catch (e) {
      alert((e as Error).message || 'Failed to pin score');
    } finally {
      setPinning(false);
    }
  };

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.loadingContainer}>
          <div className={styles.loadingText}>Loading score...</div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.container}>
        <div className={styles.errorContainer}>
          <div className={styles.errorText}>{error}</div>
          <button
            className={styles.backButton}
            onClick={() => goBack({ screen: 'profile', params: { userId: navigationData?.userId } })}
          >
            Back
          </button>
        </div>
      </div>
    );
  }

  const mods = score.mods ?? [];
  const judgments: NonNullable<ScoreDetail['judgments']> = score.judgments || {};
  const isOwner = !!user?.uid && score.userId === user.uid;

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.backButtonContainer}>
          <button
            className={styles.backButton}
            onClick={() => {
              soundManager.playButtonsound();
              // Where Up goes from a /score/x link: this score's player, which is only known
              // once the score loads
              goBack({ screen: 'profile', params: { userId: score.userId || navigationData?.userId } });
            }}
          >
            <Icon name="arrow-left" size={16} /> Back to Profile
          </button>
        </div>

        <div className={styles.mapHeader}>
          <h1
            className={styles.mapTitle}
            onClick={() => {
              soundManager.playButtonsound();
              onNavigate('mapInfo', {
                map: {
                  mapsetId: score.mapId, songName: score.mapTitle, artistName: score.mapArtist
                } as NavigationParams['map'],
              });
            }}
          >
            {score.mapTitle || 'Unknown Title'}
          </h1>
          <div className={styles.mapArtist}>by {score.mapArtist || 'Unknown Artist'}</div>
          <div className={styles.mapDifficulty}>[{score.difficultyName || 'Unknown'}]</div>
        </div>

        <div className={styles.mainScoreDisplay}>
          <div className={styles.gradeDisplay}>
            <div className={styles.grade} style={{ color: getGradeColor(score.grade) }}>
              {score.grade}
            </div>
          </div>
          <div className={styles.scoreInfo}>
            <div className={styles.scoreValue}>{formatNumber(score.score)}</div>
            <div className={styles.accuracyValue}>{formatAccuracy(score.accuracy)}</div>
            {score.pp !== null && (
              <div className={styles.ppDisplay}>
                <span className={styles.ppValue}>{Math.round(score.pp)}</span>
                <span className={styles.ppLabel}>pp</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className={styles.content}>
        <div className={styles.statsSection}>
          <h3 className={styles.sectionTitle}>Performance details</h3>
          <div className={styles.statsGrid}>
            <div className={styles.statCard}>
              <div className={styles.statLabel}>MAX COMBO</div>
              <div className={styles.statValue}>{score.maxCombo}x</div>
            </div>
            {mods.length > 0 && (
              <div className={styles.statCard}>
                <div className={styles.statLabel}>MODS</div>
                <div className={styles.statValue}>{formatMods(mods, ', ', score.modSettings)}</div>
              </div>
            )}
            <div className={styles.statCard}>
              <div className={styles.statLabel}>PLAYED</div>
              <div className={styles.statValue}>
                {score.playedAt ? formatRelativeTime(score.playedAt) : 'Unknown'}
              </div>
            </div>
          </div>
        </div>

        <div className={styles.judgmentsSection}>
          <h3 className={styles.sectionTitle}>Hit Judgments</h3>
          <div className={styles.judgmentsGrid}>
            {JUDGMENT_CARDS.map(([key, label, color]) => (
              <div key={key} className={styles.judgmentCard}>
                <div className={styles.judgmentLabel}>{label}</div>
                <div className={styles.judgmentValue} style={{ color }}>
                  {judgments[key]}
                </div>
              </div>
            ))}
            {((judgments.caught || 0) + (judgments.catch_miss || 0) > 0) && (
              <div className={styles.judgmentCard}>
                <div className={styles.judgmentLabel}>Caught</div>
                <div className={styles.judgmentValue} style={{ color: '#60a5fa' }}>
                  {judgments.caught || 0}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className={styles.playerSection}>
          <h3 className={styles.sectionTitle}>Player</h3>
          <div className={styles.playerCard}>
            <div className={styles.playerName}>
              <span
                className={styles.playerLink}
                onClick={() => onNavigate('profile', { userId: score.userId })}
              >
                {score.username || 'Unknown Player'}
              </span>
            </div>
          </div>
        </div>

        {(score.hasReplay || isOwner) && (
          <div className={styles.replaySection}>
            {score.hasReplay && <button
              className={styles.downloadButton}
              onClick={() => {
                soundManager.playButtonsound();
                void handleDownloadReplay();
              }}
              disabled={downloadingReplay}
            >
              {downloadingReplay ? 'Downloading...' : 'Download Replay'}
            </button>}
            {isOwner && (
              <button
                className={styles.downloadButton}
                onClick={() => {
                  soundManager.playButtonsound();
                  void handleTogglePin();
                }}
                disabled={pinning}
              >
                {pinned ? 'Unpin Score' : 'Pin Score'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default ScoreDetailsScreen;