// View state for the canvas-drawn editor UI (tab, dropdowns, timing-point selection),
// never in the undo history
import { useState } from 'react';
import type { EditorTabId } from '../../core/systems/editor/chrome/editorChrome';
import type { OpenDropdownRequest } from '../../core/systems/editor/setup/difficultyClickHelpers';

export function useEditorCanvasUI() {
  const [activeTab, setActiveTab] = useState<EditorTabId>("setup");

  const [openDropdown, setOpenDropdown] = useState<OpenDropdownRequest | null>(null);
  const [dropdownScrollOffset, setDropdownScrollOffset] = useState(0);
  const [hoveredDropdownItem, setHoveredDropdownItem] = useState<string | null>(null);

  const [timingPointsScrollOffset, setTimingPointsScrollOffset] = useState(0);

  // The last point clicked, and the shift-click selection (just the anchor when one is selected)
  const [selectedTimingPointIndex, setSelectedTimingPointIndex] = useState<number | null>(0);
  const [selectedTimingPointIndices, setSelectedTimingPointIndices] = useState(() => new Set([0]));

  return {
    activeTab, setActiveTab,
    openDropdown, setOpenDropdown,
    dropdownScrollOffset, setDropdownScrollOffset,
    hoveredDropdownItem, setHoveredDropdownItem,
    timingPointsScrollOffset, setTimingPointsScrollOffset,
    selectedTimingPointIndex, setSelectedTimingPointIndex,
    selectedTimingPointIndices, setSelectedTimingPointIndices,
  };
}

export type EditorCanvasUI = ReturnType<typeof useEditorCanvasUI>;
