// Score submission and attempt reports, mixed into APIClient (see api.ts)
import { auth } from '../firebase';
import { invalidateBoards, invalidateUser } from "../../query/invalidate";
import { offlineDetector } from '../offlineDetector';
import { eventBus, EVENTS } from "../../../lib/utils/eventBus";
import { mapLoader } from "../../systems/maps/mapLoader";
import type { APIClient, ApiError } from '../api';
import type { SentAttempt } from '../attemptQueue';
import type { ModSettings } from '../../systems/gameplay/gameplayConfig';
import type { RecordedInput } from '../../systems/gameplay/inputHandlers';
import type { ScoreResultJudgments } from '../../play/buildScoreResult';
import type { CheatFlag } from '../../../../shared/inputFlags';

// The body of POST /v2/submitScore, the way scoreSubmissionService builds it
export interface ScoreSubmission {
  mapId: string;
  difficultyName: string;
  score: number;
  accuracy: number;
  maxCombo: number;
  judgments: ScoreResultJudgments;
  // The mods' full names
  mods: string[];
  modSettings?: ModSettings;
  inputFlags?: CheatFlag[];
  replayData: {
    inputs: RecordedInput[];
    metadata: {
      version: string;
      clientVersion: string;
      timestamp: number;
      releaseOffset: number;
      isFailed: boolean;
    };
  };
}

type SubmitScoreResponse =
  | { success: true; scoreId: string; isRanked: boolean }
  | { success: false; error: 'offline'; message: string };

interface ReportAttemptsResponse {
  added: number;
}

export const scoresMethods = {
  async submitScore(this: APIClient, scoreData: ScoreSubmission): Promise<SubmitScoreResponse> {
    // A play can't be repeated, so a stale offline flag gets a live probe before we give up
    if (offlineDetector.isOffline()) {
      const confirmedOffline = await offlineDetector.refresh();
      if (confirmedOffline) {
        return {
          success: false,
          error: 'offline',
          message: 'Cannot submit score while offline'
        };
      }
    }

    const currentUserId = auth.currentUser?.uid;

    // No retries, since the server might process a request the client timed out on and a retry
    // would duplicate the score
    let result: SubmitScoreResponse;
    try {
      result = await this.request<SubmitScoreResponse>('/v2/submitScore', {
        method: 'POST',
        body: JSON.stringify(scoreData),
        timeout: 30000,
        retries: 0
      });
    } catch (error) {
      // MAP_STATUS_CHANGED means our cached map statuses are out of date
      // The full sync runs in the background, so the submission error is reported straight away
      if ((error as ApiError)?.code === 'MAP_STATUS_CHANGED') {
        // Best effort, and it never hides the submission error
        Promise.resolve()
          .then(() => mapLoader.forceRefreshStatuses())
          .then(() => eventBus.emit(EVENTS.MAP_STATUS_REFRESHED))
          .catch(console.error);
      }

      // The player's queries might hold totals from before the submission
      if (currentUserId) {
        try {
          invalidateUser(currentUserId);
        } catch {
          // Best effort, and it never hides the submission error
        }
      }

      throw error;
    }

    if (currentUserId) {
      // Their profile and every board (ranks might move)
      invalidateUser(currentUserId);
      invalidateBoards();
    }

    eventBus.emit(EVENTS.SCORE_SUBMITTED, {
      userId: currentUserId, mapId: scoreData.mapId, score: scoreData.score
    });

    return result;
  },

  // Reports attempts that ended without a submit, which count toward playtime
  // Throws when offline, so they stay queued
  async reportAttempts(this: APIClient, attempts: SentAttempt[]): Promise<ReportAttemptsResponse> {
    if (offlineDetector.isOffline()) throw new Error('offline');
    const result = await this.request<ReportAttemptsResponse>('/v2/attempts', {
      method: 'POST',
      body: JSON.stringify({ attempts }),
      timeout: 15000,
      retries: 0
    });
    const userId = auth.currentUser?.uid;
    if (userId && result?.added) invalidateUser(userId);
    return result;
  },
};
