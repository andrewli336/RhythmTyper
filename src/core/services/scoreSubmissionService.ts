// Saves a finished ScoreResult locally, bumps the play count cache and submits it online

import { saveGameResult } from '../systems/database/localDatabase';
import { bumpInfoPlayCount } from '../query/mapWrites';
import api from './api';
import { isOnlineStatus } from '../../constants/mapStatus';
import { eventBus, EVENTS } from '../../lib/utils/eventBus';
import type { ScoreResult } from '../play/buildScoreResult';
import type { SessionUser } from './auth';
import type { ScoreSubmission } from './apiMethods/scores';

// What a submit reads from the selection the play was started from
interface SubmittedSelection {
  map?: {
    mapsetId?: string;
    id?: string;
    status?: string;
    isOnline?: boolean;
  } | null;
  difficulty?: { name?: string } | null;
}

interface SubmissionEvents {
  onSubmissionStarted?: () => void;
}

// `saved` is true only if the SERVER accepted the play, or for guests and local maps,
// if the local save worked
export async function submitScore({
  scoreResult,
  selectedMap,
  user,
  isMounted = () => true,
  events = {}
}: {
  scoreResult: ScoreResult;
  selectedMap: SubmittedSelection;
  user: Pick<SessionUser, 'uid' | 'profile'> | null | undefined;
  isMounted?: () => boolean;
  events?: SubmissionEvents;
}): Promise<{ saved: boolean }> {
  try {
    const mapsetId = selectedMap.map?.mapsetId || selectedMap.map?.id || 'unknown';

    // The one key local plays are saved and read under, so the local save and submission agree
    const difficultyName = selectedMap.difficulty?.name || 'default';

    // The local save waits for pp, so it's kept OFF the submit's path
    // Otherwise a pp calculation that never finishes would lose the play
    const localSave = scoreResult.pp.promise!.then(() => saveGameResult({
      userId: user?.uid || 'guest',
      username: user?.profile?.username || 'Guest',
      mapsetId: mapsetId,
      difficultyName,
      scoringState: {
        ...scoreResult.scoringState,
        score: scoreResult.score,
        // The score screen's pp, with unranked mods counted
        pp: scoreResult.pp.client || 0,
      },
      inputs: scoreResult.replay.inputs,
      // Only the fields something actually reads
      metadata: {
        difficulty: difficultyName,
        timestamp: Date.now(),
        mods: scoreResult.mods.shortNames,
        ...(scoreResult.modSettings && { modSettings: scoreResult.modSettings }),
        releaseOffset: scoreResult.replay.releaseOffset
      }
    }).then(saved => {
      // The in-game board and song select's local board read again when this fires
      eventBus.emit(EVENTS.LOCAL_SCORES_UPDATED, { mapsetId, difficultyName });
      return saved;
    }));

    // For guests and local maps, the local save is all there is, so wait for it
    const isLocalMap = !isOnlineStatus(selectedMap.map?.status);
    if (!user?.uid || !selectedMap.map?.isOnline || isLocalMap) {
      await localSave;
      return { saved: true };
    }

    // From here on `saved` is about the server, so a failed local save shouldn't change it
    localSave.catch(error => console.error(error));

    // The map page shows the play before it fetches again
    bumpInfoPlayCount(mapsetId, difficultyName);

    // No difficulty id, since the .rtm diffId is a different id space, so it's matched by name
    const submissionDataV2: ScoreSubmission = {
      mapId: mapsetId,
      difficultyName,
      score: scoreResult.score,
      accuracy: scoreResult.accuracy,
      maxCombo: scoreResult.maxCombo,
      judgments: scoreResult.judgments,
      mods: scoreResult.mods.fullNames,
      ...(scoreResult.modSettings && { modSettings: scoreResult.modSettings }),
      inputFlags: scoreResult.inputFlags,
      // No pp, since the server works out its own
      replayData: {
        inputs: scoreResult.replay.inputs,
        metadata: {
          version: '1.0.0',
          // Lets the server's replay check tell an older client's judging apart
          clientVersion: String(__BUILD_TIMESTAMP__),
          timestamp: Date.now(),
          releaseOffset: scoreResult.replay.releaseOffset,
          // submitScore reads isFailed before the sanitizer drops it, to zero out failed NF plays
          isFailed: scoreResult.replay.everFailed
        }
      }
    };

    if (isMounted()) {
      events.onSubmissionStarted?.();
    }

    // One attempt and no deadline here, since the server might process a timed-out request and a
    // retry would duplicate the score
    const onlineResult = await api.submitScore(submissionDataV2);
    return { saved: Boolean(onlineResult?.success) };
  } catch (error) {
    // Any failure here means the server doesn't have this score
    console.error(error);
    return { saved: false };
  }
}
