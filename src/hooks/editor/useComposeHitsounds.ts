import { useEffect, useRef } from 'react';
import hitsoundManager from "../../core/managers/hitsoundManager";
import { holdLoopManager } from "../../core/managers/holdLoopManager";
import { soundManager } from "../../core/managers/soundManager";
import { createDefaultHoldHitsound, isHoldHitsound } from '../../constants/hitsoundConstants';
import { audioManager } from '../../core/managers/audioManager';
import { gameLoop } from '../../core/managers/gameLoop';
import { isOnHiddenLayer } from '../../core/systems/editor/compose/layerHelpers';
import { forEachNoteInRange } from '../../core/systems/editor/notes/noteTimeIndex';
import { hasTapHitsound } from '../../../shared/noteKinds';
import type { ObjectId } from '../../core/systems/editor/editorDocument';
import type { Layered } from '../../core/systems/editor/compose/layerHelpers';
import type { MapNote, NoteHitsound } from '../../types/notes';
import type { EditorDoc } from './useEditorDocument';
import type { EditorAudio } from './useEditorAudio';
import type { EditorCanvasUI } from './useEditorCanvasUI';
import type { EditorLayers } from './useEditorLayers';

interface ComposeHitsoundsOptions {
  doc: Pick<EditorDoc, 'mapData'>;
  audio: Pick<EditorAudio, 'audioState' | 'audioStateRef'>;
  ui: Pick<EditorCanvasUI, 'activeTab'>;
  layers: Pick<EditorLayers, 'hiddenLayerIds'>;
  env: { showTestGameplay: boolean };
}

function scaleHitsoundVolume(hitsound: NoteHitsound | undefined, volumeMultiplier: number): NoteHitsound | undefined {
  if (!hitsound) return hitsound;

  if (isHoldHitsound(hitsound)) {
    return {
      ...hitsound,
      start: { ...hitsound.start, volume: Math.round(hitsound.start.volume! * volumeMultiplier) },
      hold: { ...hitsound.hold, volume: Math.round(hitsound.hold.volume! * volumeMultiplier) },
      end: { ...hitsound.end, volume: Math.round(hitsound.end.volume! * volumeMultiplier) }
    };
  }

  if (hitsound.volume !== undefined) {
    return { ...hitsound, volume: Math.round(hitsound.volume * volumeMultiplier) };
  }

  return hitsound;
}

// Plays compose-tab hitsounds from a GameLoop subscriber, so we don't re-render 60 times a second
export function useComposeHitsounds({ doc, audio, ui, layers, env }: ComposeHitsoundsOptions) {
  const { mapData } = doc;
  const { audioState, audioStateRef } = audio;
  const { activeTab } = ui;
  const { hiddenLayerIds } = layers;
  const { showTestGameplay } = env;
  const previousTimeRef = useRef(0);
  const wasPlayingRef = useRef(false);

  // Refs only: nothing renders from this, and state re-rendered the whole editor on every hold
  const activeHoldNotesRef = useRef(new Set<ObjectId>());
  const completedTypingSectionsRef = useRef(new Set<ObjectId>());
  const mapDataRef = useRef(mapData);
  mapDataRef.current = mapData;

  // Read live inside the GameLoop subscriber, so it doesn't have to re-subscribe
  const hiddenLayerIdsRef = useRef(hiddenLayerIds);
  hiddenLayerIdsRef.current = hiddenLayerIds;

  useEffect(() => () => holdLoopManager.stopAllLoops(), [activeTab]);

  useEffect(() => {
    if (activeTab !== 'compose' || showTestGameplay) {
      return;
    }

    gameLoop.subscribe('compose-hitsounds', () => {
      const state = audioStateRef.current;
      if (!state.isPlaying || state.duration === 0) return;

      const data = mapDataRef.current;
      const currentDifficulty = data.difficulties[data.currentDifficulty];
      if (!currentDifficulty) return;

      const composedNotes = currentDifficulty.composedNotes || [];
      const typingSections = currentDifficulty.typingSections || [];

      // Hidden layers (editor-only) don't play hitsounds
      const isLayerHidden = (obj: Layered) => isOnHiddenLayer(obj, currentDifficulty.layersEnabled, hiddenLayerIdsRef.current);

      const currentTime = audioManager.getCurrentTime();
      const previousTime = previousTimeRef.current;

      if (!state.playbackHitsoundsEnabled || !hitsoundManager.initialized) {
        previousTimeRef.current = currentTime;
        wasPlayingRef.current = state.isPlaying;
        return;
      }

      const seekDiff = Math.abs(currentTime - previousTime);
      if (seekDiff > 0.5) {
        activeHoldNotesRef.current = new Set();
        holdLoopManager.stopAllLoops();
        completedTypingSectionsRef.current = new Set();
        previousTimeRef.current = currentTime;
        wasPlayingRef.current = state.isPlaying;
        return;
      }

      const timeDiff = currentTime - previousTime;
      const isNormalPlayback = wasPlayingRef.current && timeDiff > 0 && timeDiff < 0.2;

      previousTimeRef.current = currentTime;
      wasPlayingRef.current = state.isPlaying;

      if (!isNormalPlayback) {
        return;
      }

      // This stacks on top of the existing volume settings
      const editorVolume = state.editorHitsoundVolume ?? 1.0;

      const currentActiveHolds = activeHoldNotesRef.current;
      const newActiveHoldNotes = new Set(currentActiveHolds);

      // Only the notes that overlap this frame's time span, in start order (going through
      // every note took ~15ms a frame on huge maps)
      const visitedHolds = new Map<ObjectId, MapNote>();
      forEachNoteInRange(composedNotes, previousTime, currentTime, note => {
        if (note.type === 'hold') visitedHolds.set(note.id, note);
        if (isLayerHidden(note)) return;
        const timeSincePlaced = note.placedAt ? Date.now() - note.placedAt : Infinity;
        const shouldPlayHitsound = timeSincePlaced > 200 && note.hitsound;

        if (hasTapHitsound(note)) {
          const crossedNote = previousTime < note.startTime && currentTime >= note.startTime;
          if (crossedNote && shouldPlayHitsound) {
            const scaledHitsound = scaleHitsoundVolume(note.hitsound, editorVolume);
            hitsoundManager.playTapNote(scaledHitsound, 0, { masterVolumeOnly: true });
          }
        } else if (note.type === 'hold') {
          const crossedStart = previousTime < note.startTime && currentTime >= note.startTime;
          const crossedEnd = previousTime < note.endTime! && currentTime >= note.endTime!;
          const isDuringHold = currentTime >= note.startTime && currentTime < note.endTime!;

          if (crossedEnd) {
            if (shouldPlayHitsound) {
              const scaledHitsound = scaleHitsoundVolume(note.hitsound, editorVolume);
              hitsoundManager.playHoldNoteEnd(scaledHitsound, 0, { masterVolumeOnly: true });
            }
            newActiveHoldNotes.delete(note.id);
          }

          if (crossedStart) {
            if (shouldPlayHitsound) {
              const scaledHitsound = scaleHitsoundVolume(note.hitsound, editorVolume);
              hitsoundManager.playHoldNoteStart(scaledHitsound, 0, { masterVolumeOnly: true });
            }
            newActiveHoldNotes.add(note.id);
          }

          if (isDuringHold) {
            newActiveHoldNotes.add(note.id);
          } else if (currentTime > note.endTime!) {
            newActiveHoldNotes.delete(note.id);
          }
        }
      });
      // An active hold outside the range has either ended, or an edit moved or deleted it
      for (const id of newActiveHoldNotes) {
        if (!visitedHolds.has(id)) newActiveHoldNotes.delete(id);
      }

      activeHoldNotesRef.current = newActiveHoldNotes;

      newActiveHoldNotes.forEach(noteId => {
        if (!currentActiveHolds.has(noteId)) {
          // We went through every active hold above
          const note = visitedHolds.get(noteId);
          if (note && hitsoundManager.audioContext) {
            const timeSincePlaced = note.placedAt ? Date.now() - note.placedAt : Infinity;
            if (timeSincePlaced > 100) {
              const baseHitsound = note.hitsound ?? createDefaultHoldHitsound();
              const hitsoundToUse = scaleHitsoundVolume(baseHitsound, editorVolume);

              const startTime = hitsoundManager.audioContext.currentTime;
              const durationInSongTime = note.endTime! - currentTime;
              const durationInRealTime = durationInSongTime / (state.playbackRate || 1);
              const endTimeInAudioContext = startTime + durationInRealTime;

              const loopData = hitsoundManager.playHoldNoteLoop(hitsoundToUse, startTime, endTimeInAudioContext, { masterVolumeOnly: true });

              if (loopData) {
                holdLoopManager.startLoop(noteId!, loopData);
              }
            }
          }
        }
      });

      currentActiveHolds.forEach(noteId => {
        if (!newActiveHoldNotes.has(noteId)) {
          holdLoopManager.stopLoop(noteId!);
        }
      });

      const currentCompleted = completedTypingSectionsRef.current;
      typingSections.forEach(section => {
        if (isLayerHidden(section)) return;
        if (!currentCompleted.has(section.id)) {
          if (previousTime < section.endTime && currentTime >= section.endTime) {
            soundManager.playCorrectsound();
            const newCompleted = new Set([...currentCompleted, section.id]);
            completedTypingSectionsRef.current = newCompleted;
          }
        }
      });
    }, 90); // Priority 90: after audio (10) and before the editor render (100)

    return () => {
      gameLoop.unsubscribe('compose-hitsounds');
    };
  }, [activeTab, showTestGameplay, audioStateRef]);

  // Reset when playback stops
  useEffect(() => {
    // During test gameplay, GameplayRenderer handles all of it
    if (showTestGameplay) {
      return;
    }

    if (!audioState.isPlaying) {
      holdLoopManager.stopAllLoops();
      activeHoldNotesRef.current = new Set();
      completedTypingSectionsRef.current = new Set();
    }
  }, [audioState.isPlaying, showTestGameplay]);
}
