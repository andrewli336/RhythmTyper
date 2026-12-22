// The one place gameplay health changes
// Replays use the same numbers but never open the fail menu

import type { Judgment } from '../../../../shared/types';
import type { EngineRef } from './engineState';
import type { ModsManager } from '../mods/modsSystem';

export type InstantFailMods = Pick<ModsManager, 'checkInstantFail'>;

const MISS_HEALTH_DAMAGE = 15;
const CATCH_MISS_HEALTH_DAMAGE = 5;

// Replays read the same table, or a replay could show a pass where the player failed
const HIT_HEALTH_GAIN: Readonly<Partial<Record<Judgment, number>>> = { perfect: 5, good: 5, caught: 5, ok: 2 };

// For a typing section settled with any hit judgment
const TYPING_HIT_HEALTH_GAIN = 10;

// everFailed, which zeroes pp, is always set, but the fail menu only opens in live play
function reachZero(engineRef: EngineRef, replay: boolean): void {
  engineRef.current.state.health = 0;
  engineRef.current.state.everFailed = true;
  if (!replay) engineRef.current.flags.failPending = true;
}

function damageHealth(engineRef: EngineRef, amount: number, replay: boolean): void {
  const newHealth = Math.max(0, engineRef.current.state.health - amount);
  if (newHealth === 0) reachZero(engineRef, replay);
  else engineRef.current.state.health = newHealth;
}

// Sudden Death and Perfect fail you instantly on a judgment that counts
function applyInstantFail(engineRef: EngineRef, modsManager: InstantFailMods, judgment: Judgment, replay: boolean): void {
  if (modsManager.checkInstantFail(judgment)) reachZero(engineRef, replay);
}

export const isMissJudgment = (judgment: Judgment): boolean => judgment === 'miss' || judgment === 'catch_miss';

// `replay` only changes how a fail gets recorded, never the numbers
export function applyJudgmentHealth(
  engineRef: EngineRef, modsManager: InstantFailMods, judgment: Judgment, { replay = false }: { replay?: boolean } = {}
): void {
  const gain = HIT_HEALTH_GAIN[judgment];
  if (gain) {
    engineRef.current.state.health = Math.min(100, engineRef.current.state.health + gain);
  } else if (isMissJudgment(judgment)) {
    const damage = judgment === 'catch_miss' ? CATCH_MISS_HEALTH_DAMAGE : MISS_HEALTH_DAMAGE;
    damageHealth(engineRef, damage, replay);
  }
  applyInstantFail(engineRef, modsManager, judgment, replay);
}

export function applyTypingHealth(
  engineRef: EngineRef, modsManager: InstantFailMods, judgment: Judgment, { replay = false }: { replay?: boolean } = {}
): void {
  if (judgment === 'perfect' || judgment === 'good' || judgment === 'ok') {
    engineRef.current.state.health = Math.min(100, engineRef.current.state.health + TYPING_HIT_HEALTH_GAIN);
  } else if (judgment === 'miss') {
    damageHealth(engineRef, MISS_HEALTH_DAMAGE, replay);
  }
  applyInstantFail(engineRef, modsManager, judgment, replay);
}
