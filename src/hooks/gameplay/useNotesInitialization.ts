import { useEffect } from 'react';
import { calculateSkipIntroData, calculateAllBreaks } from "../../core/systems/gameplay/breakCalculations";
import type { EngineRef } from '../../core/systems/gameplay/engineState';
import type { GameplayBurst } from '../../core/systems/gameplay/burstTracker';
import type { MapNote, MapTypingSection } from '../../types/notes';

interface UseNotesInitializationOptions {
  notes: MapNote[];
  bursts: GameplayBurst[];
  typingSections: MapTypingSection[];
  testMode: boolean;
  startTime: number;
  engineRef: EngineRef;
}

// Sets up the note manager, breaks and skip intro when the notes change (mods already applied)
export function useNotesInitialization({ notes, bursts, typingSections, testMode, startTime, engineRef }: UseNotesInitializationOptions): void {
  useEffect(() => {
    if (notes.length > 0 || typingSections.length > 0 || bursts.length > 0) {
      // In test mode starting from later on, drop the notes before the start time
      const filteredNotes = testMode && startTime > 0
        ? notes.filter(note => (note.type === 'hold' ? note.endTime! : note.startTime) > startTime)
        : notes;

      engineRef.current.state.noteManager.initialize(filteredNotes, bursts);

      engineRef.current.state.judgmentPopups = [];
      engineRef.current.state.glowHitEffects = [];

      // A burst is played through like a typing section, so there's no break inside one
      const spans = bursts.length > 0 ? [...typingSections, ...bursts] : typingSections;
      engineRef.current.state.allBreaks = calculateAllBreaks(notes, spans);
      const skipData = calculateSkipIntroData(notes, spans);

      // Skip intro stays hidden until the game starts
      engineRef.current.state.skipIntroState = {
        ...engineRef.current.state.skipIntroState,
        ...skipData,
        isBreakActive: false,
        animationState: 'hidden',
        skipFadeStart: 0
      };

      engineRef.current.flags.skipAttempt = false;
    } else {
      engineRef.current.state.noteManager.initialize([]);
    }
    // Hit notes' fade timers would otherwise keep firing after the run has gone
    const { noteManager } = engineRef.current.state;
    return () => noteManager.cleanup();
  }, [notes, bursts, typingSections, testMode, startTime, engineRef]);
}
