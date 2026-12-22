// Where a run is, as one value, so separate flags can't disagree, such as a fail menu
// showing over a retry's reload
// Every change goes through nextPhase, so only the moves drawn below can happen
//
//   loading ──start──► playing ◄──resume── paused
//                        │  └────pause────────┘
//               fail ────┤
//                        ▼              finish
//                     failing ─failMenu─► failed      playing ──► results
//
//   retry: playing, paused, failing, failed or results → retrying ──start──► playing
//   quit: anywhere → exited

import type { Engine, RunPhase } from '../systems/gameplay/engineState';

export type RunEvent = 'start' | 'pause' | 'resume' | 'fail' | 'failMenu' | 'finish' | 'retry' | 'quit';

// useGameplayFlow's send, returning whether the event applied
export type SendRunEvent = (event: RunEvent) => boolean;

const RETRY = { retry: 'retrying' } as const;
const QUIT = { quit: 'exited' } as const;

const TRANSITIONS: Record<RunPhase, Partial<Record<RunEvent, RunPhase>>> = {
  loading: { start: 'playing', ...QUIT },
  playing: { pause: 'paused', fail: 'failing', finish: 'results', ...RETRY, ...QUIT },
  paused: { resume: 'playing', ...RETRY, ...QUIT },
  // The fail sound plays and the menu fades in, which Escape can't skip but a retry can
  failing: { failMenu: 'failed', ...RETRY, ...QUIT },
  failed: { ...RETRY, ...QUIT },
  results: { ...RETRY, ...QUIT },
  retrying: { start: 'playing', ...QUIT },
  exited: {},
};

function nextPhase(phase: RunPhase, event: RunEvent): RunPhase {
  return TRANSITIONS[phase]?.[event] ?? phase;
}

export const canHappen = (phase: RunPhase, event: RunEvent): boolean => nextPhase(phase, event) !== phase;

// Moves `engine.phase` along, returning whether the event applied
export function advancePhase(engine: Pick<Engine, 'phase'>, event: RunEvent): boolean {
  const to = nextPhase(engine.phase, event);
  if (to === engine.phase) return false;
  engine.phase = to;
  return true;
}

// Whether the run is on screen, meaning it's not in its first load or a retry's reload
export const isStarted = (phase: RunPhase): boolean => phase !== 'loading' && phase !== 'retrying' && phase !== 'exited';

// Which menus each phase shows
export const showsPauseMenu = (phase: RunPhase): boolean => phase === 'paused';
export const showsFailMenu = (phase: RunPhase): boolean => phase === 'failing' || phase === 'failed';
export const showsScoreScreen = (phase: RunPhase): boolean => phase === 'results';
