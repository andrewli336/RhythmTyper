// The run's time state, in engineRef.current.state.time for per-frame code and in React
// state for the UI, and the setter writes both
import { useState, useCallback } from 'react';
import type { EngineRef, EngineTime } from '../../core/systems/gameplay/engineState';
import type { StateSetter } from '../../core/play/pauseHandlers';

export function useMirroredGameState(engineRef: EngineRef): [EngineTime, StateSetter<EngineTime>] {
  const [gameState, setReactState] = useState<EngineTime>(engineRef.current.state.time);

  const setGameState = useCallback<StateSetter<EngineTime>>((update) => {
    const next = typeof update === 'function' ? update(engineRef.current.state.time) : update;
    engineRef.current.state.time = next;
    setReactState(next);
  }, [engineRef]);
  return [gameState, setGameState];
}
