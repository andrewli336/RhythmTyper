import { useState } from 'react';
import { createDefaultTapHitsound } from '../../constants/hitsoundConstants';
import { recordingStart, isTypingDialogOpen } from '../../core/systems/editor/compose/typingDraft';
import type { ComposeModeId } from '../../core/systems/editor/compose/composeMode';
import type { TypingDraft } from '../../core/systems/editor/compose/typingDraft';
import type { Selection } from '../../core/systems/editor/editorDocument';
import type { NoteHitsound } from '../../types/notes';

// The compose tab's state: mode, selection, snap, timeline view, hitsounds and typing sections
export function useComposeState() {
  const [composeMode, setComposeMode] = useState<ComposeModeId>("regular");
  const [selectedNotes, setSelectedNotes] = useState<Selection>(new Set());
  const [selectedTypingSections, setSelectedTypingSections] = useState<Selection>(new Set());
  const [snapInterval, setSnapInterval] = useState(4);

  const [editorHitsound, setEditorHitsound] = useState<NoteHitsound | null>(() => createDefaultTapHitsound());
  const [defaultHitsound, setDefaultHitsound] = useState<NoteHitsound>(() => createDefaultTapHitsound());

  const [timelineZoom, setTimelineZoom] = useState(1);

  const [showTimeSpacing, setShowTimeSpacing] = useState(false);
  const [showTimingPointsInTimeline, setShowTimingPointsInTimeline] = useState(false);
  const [showBookmarks, setShowBookmarks] = useState(true);

  // The typing section that's being made or edited (core/systems/editor/compose/typingDraft.ts)
  const [typingDraft, setTypingDraft] = useState<TypingDraft>(null);

  return {
    composeMode, setComposeMode, selectedNotes, setSelectedNotes, selectedTypingSections, setSelectedTypingSections,
    snapInterval, setSnapInterval, editorHitsound, setEditorHitsound, defaultHitsound, setDefaultHitsound,
    timelineZoom, setTimelineZoom, showTimeSpacing, setShowTimeSpacing,
    showTimingPointsInTimeline, setShowTimingPointsInTimeline, showBookmarks, setShowBookmarks,
    typingDraft, setTypingDraft,
    // Read-only views of the draft, for the renderer and the key handlers
    typingSectionStart: recordingStart(typingDraft),
    showTypingInput: isTypingDialogOpen(typingDraft),
  };
}

export type ComposeState = ReturnType<typeof useComposeState>;
