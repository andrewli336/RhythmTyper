// What gameplay is allowed to do and where its results go, so it never imports multiplayerService
// A session must stay the same object for as long as the game screen is mounted

import { multiplayerService } from './multiplayerService';
import type { Unsubscribe } from 'firebase/database';
import type { SessionUser } from './auth';
import type { ScoreResult } from '../play/buildScoreResult';
import type { LiveScore } from './multiplayer/roomData';
import type { NavigationParams, Screen } from '../navigation/navigationStack';

// The live score channel for a multiplayer run
export interface LiveChannel {
  publish(score: number, maxCombo: number, accuracy: number, scoreV2: number): void;
  subscribe(callback: (liveScores: Record<string, LiveScore>) => void): Unsubscribe;
  readonly scoreV2Enabled: boolean;
}

// The router's navigate (App.tsx)
type Navigate = (screen: Screen, data?: NavigationParams) => void;

export interface GameplaySession {
  mode: 'solo' | 'editorTest' | 'multiplayer';
  selfUid: string | null;
  // null until the profile loads and for guests, shown as 'Guest', never "You"
  playerName: string | null;
  canRetry: boolean;
  // Also covers auto-pausing when hidden
  canPause: boolean;
  live: LiveChannel | null;
  submitResult: ((scoreResult: ScoreResult) => void) | null;
  onShowResults: (() => void) | null;
  onQuit: (() => void) | null;
}

type SessionIdentity = Pick<SessionUser, 'uid' | 'profile'> | null | undefined;

function identity(user: SessionIdentity): Pick<GameplaySession, 'selfUid' | 'playerName'> {
  return {
    selfUid: user?.uid || null,
    playerName: user?.profile?.username || null,
  };
}

export function createSoloSession(
  { user, onQuit = null }: { user?: SessionIdentity; onQuit?: (() => void) | null } = {},
): GameplaySession {
  return {
    mode: 'solo',
    ...identity(user),
    canRetry: true,
    canPause: true,
    live: null,
    submitResult: null,
    onShowResults: null,
    onQuit,
  };
}

export function createEditorTestSession({ onQuit = null }: { onQuit?: (() => void) | null } = {}): GameplaySession {
  return {
    mode: 'editorTest',
    selfUid: null,
    playerName: null,
    canRetry: true,
    canPause: true,
    live: null,
    submitResult: null,
    onShowResults: null,
    onQuit,
  };
}

// getOnNavigate reads the CURRENT onNavigate through a ref, so it's never out of date
// onQuit is the same quit handler a solo play uses, and that's intended
export function createMultiplayerSession({ roomCode, user, getOnNavigate, onQuit = null }: {
  roomCode: string;
  user: SessionIdentity;
  getOnNavigate: () => Navigate;
  onQuit?: (() => void) | null;
}): GameplaySession {
  return {
    mode: 'multiplayer',
    ...identity(user),
    canRetry: false,
    canPause: false,
    onQuit,
    live: {
      // It's throttled inside publishLiveScore, so it's fine to call every frame
      publish(score: number, maxCombo: number, accuracy: number, scoreV2: number) {
        multiplayerService.publishLiveScore(score, maxCombo, accuracy, scoreV2);
      },
      subscribe(callback: (liveScores: Record<string, LiveScore>) => void) {
        return multiplayerService.subscribeToLiveScores(callback);
      },
      // Read live, never snapshotted, since an RTDB listener changes this mid-game
      get scoreV2Enabled() {
        return multiplayerService.scoreV2Enabled;
      },
    },
    // Only the four main judgments go to the room, and that's intended
    // Waiting for pp here is safe, since saving the play doesn't wait on this
    submitResult(scoreResult: ScoreResult) {
      scoreResult.pp.promise!.then(pp => multiplayerService.submitResult({
        score: scoreResult.score,
        scoreV2: scoreResult.scoreV2,
        accuracy: scoreResult.accuracy,
        maxCombo: scoreResult.maxCombo,
        pp: pp.client || 0,
        grade: scoreResult.grade,
        mods: scoreResult.mods.shortNames,
        judgments: {
          perfect: scoreResult.judgments.perfect, good: scoreResult.judgments.good,
          ok: scoreResult.judgments.ok, miss: scoreResult.judgments.miss
        },
      })).catch(err => console.error(err));
      // Live scores stay while others play, and startCountdown clears them for the next round
    },
    onShowResults() {
      multiplayerService.setReady(false).catch(error => console.warn(error));
      getOnNavigate()('multiplayerRoom', { roomCode, showResults: true });
    },
  };
}
