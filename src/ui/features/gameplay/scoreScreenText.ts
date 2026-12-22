// Results screen text that depends on state: the pp line and unranked mods list

import type { ModSettings } from '../../../core/systems/gameplay/gameplayConfig';
import type { ModRef } from '../../../../shared/types';

interface PPDisplayState {
  isReplayMode?: boolean;
  replayScore?: { pp?: number } | null;
  mirroredPP?: number | null;
  serverPP?: number | null;
  ppSubmissionStarted?: boolean;
}

// A replay shows its stored pp
// Otherwise it shows the engine's copy of the server's answer, then the prop, where only
// null or undefined count as missing
// -1 means the calculation failed
export function ppDisplayText({ isReplayMode, replayScore, mirroredPP, serverPP, ppSubmissionStarted }: PPDisplayState): string {
  if (isReplayMode && replayScore?.pp !== undefined) {
    return `${Math.round(replayScore.pp)}pp`;
  }

  const currentPP = mirroredPP !== null && mirroredPP !== undefined ? mirroredPP : serverPP;

  if (currentPP === -1) return 'PP Failed';
  if (currentPP !== null && currentPP !== undefined) return `${Math.round(currentPP)}pp`;
  if (ppSubmissionStarted) return 'Loading...';
  return 'Calculating...';
}

// The run's mods that make it unranked, or unsaved for autoplay, each with its value
export function unrankedModLabels(mods: readonly ModRef[], modSettings: ModSettings | null | undefined): string[] {
  const labels: Record<string, string> = {
    AT: 'Autoplay',
    TS: 'Touchscreen',
    RD: 'Random note placement',
    MH: 'Horizontal mirror',
    MV: 'Vertical mirror',
    CR: `Custom rate: ${modSettings?.rate ?? 1}x`,
    CO: `Custom OD: ${modSettings?.od ?? 5}`,
  };
  // A mod that's still an unresolved object is never one of these
  return mods.filter((mod): mod is string => (mod as string) in labels).map(mod => labels[mod]);
}
