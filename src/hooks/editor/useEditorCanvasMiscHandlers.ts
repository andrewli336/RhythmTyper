// The editor canvas's other inputs: right-click and double-click (bookmarks and
// typing-section text), blocking drag-and-drop, and the wheel (scrolls a dropdown,
// or otherwise seeks one snap subdivision per tick)
import { useCallback } from 'react';
import { getGameCoords } from "../../core/rendering/simpleCanvasSetup";
import { audioManager } from "../../core/managers/audioManager";
import { calculateBeatSeekTime } from "../../core/systems/editor/timeline/audioHelpers";
import settingsManager from "../../core/managers/settingsManager";
import { findActiveTimingPoint } from "../../core/systems/editor/timing/timingHelpers";
import { getBookmarkAtPoint } from "../../core/rendering/timeline/timelineBookmarks";
import { composeVisualTime } from "../../core/systems/editor/compose/composeClock";
import { findVisibleTypingSection } from "../../core/systems/notes/typingSectionTiming";
import { editSection } from '../../core/systems/editor/compose/typingDraft';
import { isOverTypingSectionText } from "../../core/systems/editor/compose/composeClickHandler";
import type { EditorEventProps } from './useEditorEventHandlers';

export const useEditorCanvasMiscHandlers = (props: EditorEventProps) => {
  const { editorRef, doc, audio, compose, ui, dialogs, env } = props;
  const { mapData, timingPoints } = doc;
  const { audioState } = audio;
  const {
    snapInterval, timelineZoom, showBookmarks, setTypingDraft,
  } = compose;
  const { activeTab, openDropdown, setDropdownScrollOffset } = ui;
  const { openBookmarkRename, deleteBookmark } = dialogs;
  const { canvasRef } = env;

  const handleContextMenu = useCallback((event: MouseEvent) => {
    event.preventDefault();

    const canvas = canvasRef.current;
    if (!canvas) return;
    const coords = getGameCoords(event, canvas);

    // Right-click a bookmark marker to delete it (works on any tab)
    if (audioState.duration > 0) {
      const bm = getBookmarkAtPoint(coords, audioState, mapData, timelineZoom, showBookmarks);
      if (bm) {
        deleteBookmark?.(bm.bookmark.id);
        return;
      }
    }

    if (activeTab !== 'compose' || audioState.isPlaying) {
      return;
    }

    const currentDifficulty = mapData.difficulties?.[mapData.currentDifficulty];
    const typingSections = currentDifficulty?.typingSections || [];

    if (typingSections.length > 0) {
      // The section the renderer draws: the visible window, on the compose clock
      const activeTypingSection = findVisibleTypingSection(typingSections, composeVisualTime(audioManager.getCurrentTime()), settingsManager.get('visual.typingFadeDuration'));

      if (activeTypingSection) {
        const ctx = canvas.getContext('2d')!;

        if (isOverTypingSectionText(ctx, coords, activeTypingSection)) {
          setTypingDraft(editSection(activeTypingSection));
        }
      }
    }
  }, [activeTab, audioState, timelineZoom, showBookmarks, deleteBookmark, mapData, canvasRef,
      setTypingDraft]);

  // Double-click a bookmark marker to rename it
  const handleDoubleClick = useCallback((event: MouseEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const coords = getGameCoords(event, canvas);
    if (!audioState.duration) return;
    const bm = getBookmarkAtPoint(coords, audioState, mapData, timelineZoom, showBookmarks);
    if (bm) openBookmarkRename?.(bm.bookmark);
  }, [canvasRef, audioState, mapData, timelineZoom, showBookmarks, openBookmarkRename]);

  const handleDragOver = useCallback((event: DragEvent) => {
    event.preventDefault();
  }, []);

  const handleDrop = useCallback((event: DragEvent) => {
    event.preventDefault();
  }, []);

  const handleWheel = useCallback((event: WheelEvent) => {
    if (openDropdown && editorRef.current.dropdown.info) {
      const { needsScroll, maxScrollOffset } = editorRef.current.dropdown.info;
      if (needsScroll) {
        event.preventDefault();
        const delta = event.deltaY;
        setDropdownScrollOffset(prev => {
          const newOffset = prev + delta;
          return Math.max(0, Math.min(newOffset, maxScrollOffset));
        });
        return;
      }
    }

    const duration = audioManager.duration;
    if (!duration || duration <= 0) return;

    event.preventDefault();

    const currentTime = audioManager.getCurrentTime();
    const timing = findActiveTimingPoint(timingPoints, currentTime);

    // No timing data, so just scroll by time
    if (!timing?.bpm) {
      const scrollAmount = 2 / (timelineZoom || 1);
      const delta = event.deltaY > 0 ? scrollAmount : -scrollAmount;
      const newTime = Math.max(0, Math.min(duration, currentTime + delta));
      audioManager.seekTo(newTime);
      return;
    }

    // One subdivision per tick, the same as the prev/next beat buttons
    const direction = event.deltaY > 0 ? 'next' : 'prev';
    audioManager.seekTo(calculateBeatSeekTime(currentTime, timing, snapInterval, direction, duration));
  }, [openDropdown, setDropdownScrollOffset, timelineZoom, timingPoints,
      snapInterval, editorRef]);

  return { handleContextMenu, handleDoubleClick, handleDragOver, handleDrop, handleWheel };
};
