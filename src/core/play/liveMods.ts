// The mods as the menu and settings have them now, since the rules modules can't read settings

import settingsManager from '../managers/settingsManager';
import { modsManager } from '../systems/mods/modsSystem';
import { sortMods } from '../systems/mods/modUtils';
import { runMods, type RunMods } from '../systems/mods/runMods';
import type { ModDefinition } from '../systems/mods/modsSystem';
import type { PlayRate } from './playRate';

// A mod as the menu or a replay has it, where a slot can be empty
type ActiveMod = ModDefinition | null | undefined;

// The playback rate and whether pitch is kept, from the active mods
// Custom Rate wins when it's allowed, otherwise it comes from the speed mod's own `effects`
export function resolvePlaybackRate(activeMods: readonly ActiveMod[], { allowCustomRate = true }: { allowCustomRate?: boolean } = {}): PlayRate {
  if (allowCustomRate && activeMods.some(mod => mod?.id === 'custom-rate')) {
    return {
      playbackRate: settingsManager.get('mods.customPlaybackRate'),
      preservesPitch: settingsManager.get('mods.preservePitch'),
    };
  }
  // Speed mods can't combine, so if a replay has two the first in sortMods order wins
  const speedMods = activeMods.filter(mod => mod?.effects?.playbackRate !== undefined);
  const [first] = sortMods(speedMods.map(mod => mod!.shortName));
  const speedMod = speedMods.find(mod => mod!.shortName === first);
  if (speedMod) {
    return { playbackRate: speedMod.effects.playbackRate as number, preservesPitch: speedMod.effects.preservesPitch as boolean };
  }
  return { playbackRate: 1.0, preservesPitch: true };
}

// The run the mods menu and settings describe now, or a selection's own `activeMods`
export function liveRunMods(
  difficulty: Parameters<typeof runMods>[1] = null,
  { activeMods = modsManager.getActiveMods(), sm = settingsManager }: {
    activeMods?: readonly ActiveMod[]; sm?: Pick<typeof settingsManager, 'get'>;
  } = {},
): RunMods {
  const has = (id: string) => activeMods.some(mod => mod?.id === id);
  return runMods({
    mods: activeMods,
    customRate: has('custom-rate') ? sm.get('mods.customPlaybackRate') : null,
    customOD: has('custom-od') ? sm.get('mods.customOD') : null,
  }, difficulty);
}
