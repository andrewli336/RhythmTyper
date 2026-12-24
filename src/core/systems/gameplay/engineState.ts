// Everything the gameplay engine holds during a run, kept in a React ref
// Hooks and core handlers change it, not the renderer, so this schema is the contract between them

import { NoteStateManager } from './NoteStateManager';
import { createInitialScoringState, type ScoringState } from './scoringSystem';
import type { Judgment } from '../../../../shared/types';
import type { FxEventType, FxNoteType, JudgmentPopupExtra } from './judgmentFx';
import type { TypingState, FadingTypingState } from './typingSystem';
import type { GameplayConfig } from './gameplayConfig';
import type { Attempt, AttemptOutcome } from './attemptTracking';
import type { Break, SkipIntroState } from './breakCalculations';
import type { BreakSectionState } from './breakAnimations';
import type { FreeTypingState } from './freeTypingHelpers';
import type { RecordedInput } from './inputHandlers';
import type { KeyPressAnimation, PausedRelease } from './inputKeys';
import type { CheatFlag } from '../../../../shared/inputFlags';

// core/play builds these values but the types live here, since game rules may not import core/play

export type RunPhase = 'loading' | 'playing' | 'paused' | 'failing' | 'failed' | 'results' | 'retrying' | 'exited';

export interface JudgmentPopup {
  id: number;
  judgment: Judgment;
  timeDiff: number;
  noteType: FxNoteType;
  eventType: FxEventType;
  createdAt: number;
  duration: number;
  extraData: JudgmentPopupExtra | null;
  pausedDuration: number;
}

// `key` is on the player's layout
export interface GlowHitEffect {
  id: number;
  key: string;
  judgment: Judgment;
  startTime: number;
  noteTime: number;
  noteEndTime: number | null;
  noteType: FxNoteType;
  eventType: FxEventType;
  duration: number;
  pausedDuration: number;
}

export interface Particle {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  lifetime: number;
  startTime: number;
  pausedDuration: number;
  gravity: number;
}

export interface EngineTime {
  currentTime: number;
  isPlaying: boolean;
  isPaused: boolean;
  pauseStartTime: number | null;
}

export interface EngineRunState {
  time: EngineTime;
  pressedKeys: Set<string>;
  noteManager: NoteStateManager;
  scoringState: ScoringState;
  health: number;
  everFailed: boolean;
  serverPP: number | null;
  livePP: number | null;
  nativePlaybackRate: number | null;
  attempt: Attempt | null;
  // input flags seen during this attempt
  inputFlags: CheatFlag[];
  judgmentPopups: JudgmentPopup[];
  glowHitEffects: GlowHitEffect[];
  particles: Particle[];
  keyPressAnimations: Record<string, KeyPressAnimation>;
  activeTypingState: TypingState | null;
  fadingTypingState: FadingTypingState | null;
  skipIntroState: SkipIntroState;
  breakSectionState: BreakSectionState;
  currentTypingSectionId: string | null | undefined;
  inputHistory: RecordedInput[];
  pausedReleases: Map<string, PausedRelease>;
  replay: { index: number };
  freeTyping: FreeTypingState;
  gameplayConfig: GameplayConfig | null;
  placementSeed: number | null;
  // modsManager.serialize() while a replay has swapped its mods in
  originalMods: string[] | null;
  allBreaks: Break[];
  elapsedTime: number;
}

export interface EngineTimers {
  pauseTooltipTimeoutId: ReturnType<typeof setTimeout> | null;
  // Song-time timer ids when headless
  typingClearTimeoutId: ReturnType<typeof setTimeout> | number | null;
  retryTimeoutId: ReturnType<typeof setTimeout> | null;
  // runEnd.ts's delay before the fail menu, not created up front
  failMenuTimeoutId?: ReturnType<typeof setTimeout> | null;
}

interface EngineCallbacks {
  flushPausedReleases: (() => void) | null;
  endAttempt: ((outcome: AttemptOutcome) => void) | null;
}

interface EngineFlags {
  initialized: boolean;
  isMounted: boolean;
  preparationComplete: boolean;
  skipAttempt: boolean;
  failPending: boolean;
  videoPlayPending: boolean;
  audioScheduled: boolean;
}

export interface Engine {
  phase: RunPhase;
  state: EngineRunState;
  timers: EngineTimers;
  callbacks: EngineCallbacks;
  flags: EngineFlags;
}

export interface EngineRef {
  current: Engine;
}

// What every attempt starts out showing, retries included
export const initialAttemptDisplay = (): Pick<EngineRunState, 'skipIntroState' | 'breakSectionState' | 'freeTyping'> => ({
  skipIntroState: {
    shouldShowSkip: false,
    isBreakActive: false,
    skipTarget: 0,
    firstNoteTime: 0,
    animationState: 'hidden',
    skipFadeStart: 0
  },
  breakSectionState: { currentBreak: null, animationState: 'hidden', fadeStart: 0 },
  freeTyping: { active: false, text: '', opacity: 0 },
});

// `noteFadeDuration()` is how many seconds a hit note stays drawn
export function createEngineState({ noteFadeDuration }: { noteFadeDuration?: () => number } = {}): Engine {
  return {
    // Only useGameplayFlow's send changes it
    phase: 'loading',
    state: {
      time: {
        currentTime: 0,
        isPlaying: false,
        isPaused: false,
        pauseStartTime: null,
      },

      pressedKeys: new Set(),

      noteManager: new NoteStateManager({ fadeDuration: noteFadeDuration }),

      scoringState: createInitialScoringState(),
      health: 100,
      // Health hit 0 at some point (No Fail keeps the run going)
      everFailed: false,
      serverPP: null,
      livePP: null, // mirrored from the live PP counter, for getGameState
      // The play's own rate, not audioManager's, which the autoplay and replay speed slider changes
      // Visual timing, WPM and UR read this, and the live rate divided by it is the view speed
      nativePlaybackRate: null,
      // For playtime, null when the run's time doesn't count (replay, autoplay, test-play)
      attempt: null,
      inputFlags: [],

      judgmentPopups: [],
      glowHitEffects: [],
      particles: [],
      keyPressAnimations: {},

      activeTypingState: null,
      fadingTypingState: null,

      ...initialAttemptDisplay(),

      currentTypingSectionId: null,

      // Recorded for the replay
      inputHistory: [],

      // Releases let go in the pause menu, by physical key, judged on resume unless the key
      // went back down first
      pausedReleases: new Map(),

      // The next recorded input to play
      replay: { index: 0 },

      // Null outside a run, where resolveOD gives the map's OD
      gameplayConfig: null,
      // This attempt's Random placement seed, recorded with the play
      placementSeed: null,

      originalMods: null,
      allBreaks: [],
      elapsedTime: 0,
    },
    timers: {
      pauseTooltipTimeoutId: null,
      typingClearTimeoutId: null,
      retryTimeoutId: null,
    },
    // Set by hooks so plain modules can call them
    callbacks: {
      // useKeyboardInput: judges the releases held back in the pause menu
      flushPausedReleases: null,
      // useAttemptTracking: ends the attempt that's going on ('retry'/'completed')
      endAttempt: null,
    },
    flags: {
      initialized: false, isMounted: true,
      preparationComplete: false, skipAttempt: false, failPending: false,
      videoPlayPending: false, audioScheduled: false
    },
  };
}
