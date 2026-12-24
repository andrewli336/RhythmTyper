// records synthetic keyboard events during play

import { useEffect } from 'react';
import { InputFlagTracker } from '../../core/systems/gameplay/inputFlags';
import type { EngineRef } from '../../core/systems/gameplay/engineState';

export function useFlagMonitor(engineRef: EngineRef): void {
  useEffect(() => {
    const tracker = new InputFlagTracker();
    const handleKey = (event: KeyboardEvent) => {
      const engine = engineRef.current;
      if (engine.phase !== 'playing') return;
      tracker.record(engine.state.inputFlags, event, engine.state.inputHistory.length);
    };

    window.addEventListener('keydown', handleKey, true);
    window.addEventListener('keyup', handleKey, true);
    return () => {
      window.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('keyup', handleKey, true);
    };
  }, [engineRef]);
}
