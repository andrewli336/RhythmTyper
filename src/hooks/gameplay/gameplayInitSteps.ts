// The self-contained steps of starting a play, run in order by useGameplayInitialization

import type { ModsManager } from '../../core/systems/mods/modsSystem';
import type { ModRef } from '../../../shared/types';

interface HitsoundsZipEntry {
  dir: boolean;
}

// The three members of an archive that hitsoundManager.loadCustomHitsounds reads
interface HitsoundsZip {
  files: Record<string, HitsoundsZipEntry>;
  file: (filename: string) => { async: (type: string) => Promise<ArrayBuffer | Blob> } | null;
  forEach: (callback: (filename: string, entry: HitsoundsZipEntry) => void) => void;
}

// The custom hitsounds, in the zip-like shape hitsoundManager.loadCustomHitsounds reads
export function hitsoundsZip(hitsoundsData: ReadonlyMap<string, ArrayBuffer | Blob>): HitsoundsZip {
  const names = [...hitsoundsData.keys()];
  return {
    files: Object.fromEntries(names.map(name => [name, { dir: false }])),
    file: (filename: string) => {
      const data = hitsoundsData.get(filename);
      if (!data) return null;
      return {
        async: (type: string) => (type === 'arraybuffer' && data instanceof Blob ? data.arrayBuffer() : Promise.resolve(data)),
      };
    },
    forEach: (callback) => names.forEach(name => callback(name, { dir: false })),
  };
}

// Turns on a replay's mods without notifying the mods' listeners
export function applyReplayMods(
  mods: Pick<ModsManager, 'silently' | 'clearAllMods' | 'getAllMods' | 'activeMods'>,
  replayMods: readonly ModRef[],
): void {
  mods.silently(() => {
    mods.clearAllMods();
    replayMods.forEach(modShortName => {
      const mod = mods.getAllMods().find(m => m.shortName === modShortName);
      if (mod) mods.activeMods.add(mod.id);
    });
  });
}
