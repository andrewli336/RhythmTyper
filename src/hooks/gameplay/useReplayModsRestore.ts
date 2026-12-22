import { useEffect } from 'react';
import { modsManager } from '../../core/systems/mods/modsSystem';
import type { EngineRef } from '../../core/systems/gameplay/engineState';

interface UseReplayModsRestoreOptions {
  engineRef: EngineRef;
  isReplayMode: boolean;
  replayData: { metadata?: { mods?: unknown } | null } | null | undefined;
}

// A replay plays with its own mods, so save the player's mods while mounted and put
// them back on unmount, without notifying the mods' listeners
export function useReplayModsRestore({ engineRef, isReplayMode, replayData }: UseReplayModsRestoreOptions): void {
  useEffect(() => {
    if (isReplayMode && replayData?.metadata?.mods) {
      // The engine is only created once with the component
      const state = engineRef.current.state;
      state.originalMods = modsManager.serialize();

      return () => {
        if (state.originalMods !== null) {
          const original = state.originalMods;
          modsManager.silently(() => modsManager.deserialize(original));
          state.originalMods = null;
        }
      };
    }
  }, [engineRef, isReplayMode, replayData]);
}
