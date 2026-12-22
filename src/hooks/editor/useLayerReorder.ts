// Drag to reorder rows in the canvas Layers panel
// consumeSuppressedClick() tells the caller to ignore the click that ends a drag

import { useState, useRef, useCallback } from 'react';
import { CANVAS_WIDTH } from '../../constants/uiConstants';
import { getLayersPanelElementAt, computeLayersPanelLayout } from '../../ui/features/editor/LayersPanelRenderer';
import { patchOpenDifficulty } from './patchOpenDifficulty';
import type { Point } from '../../constants/ui/editorElements';
import type { EditorMapData, SetMapData } from '../../core/systems/editor/editorDocument';
import type { LayerDragFeedback, LayerToolEnabled } from '../../ui/features/editor/LayersPanelRenderer';

interface LayerReorderOptions {
  mapData: EditorMapData;
  layersPanelCollapsed: boolean;
  layerToolEnabled: LayerToolEnabled;
  setMapDataWithHistory: SetMapData;
}

interface LiveLayerDrag extends LayerDragFeedback {
  startY: number;
}

const DRAG_THRESHOLD = 5; // px of vertical movement before a press counts as a drag instead of a click

export function useLayerReorder({ mapData, layersPanelCollapsed, layerToolEnabled, setMapDataWithHistory }: LayerReorderOptions) {
  const [layerDrag, setLayerDrag] = useState<LayerDragFeedback | null>(null);
  const dragRef = useRef<LiveLayerDrag | null>(null);          // the live drag state for the pointer handlers
  const suppressClickRef = useRef(false); // set after a drag so the click that follows doesn't select

  const currentLayers = useCallback(
    () => mapData.difficulties?.[mapData.currentDifficulty]?.layers || [],
    [mapData]);

  const onMouseDown = useCallback((coords: Point) => {
    const diff = mapData.difficulties?.[mapData.currentDifficulty];
    if (!diff?.layersEnabled) return;
    const layers = diff.layers || [];
    const el = getLayersPanelElementAt(coords.x, coords.y, CANVAS_WIDTH, {
      layers, collapsed: layersPanelCollapsed, toolEnabled: layerToolEnabled,
    });
    if (!el || el.type !== 'row') return; // only rows can be dragged
    const fromIndex = layers.findIndex(l => l.id === el.layerId);
    if (fromIndex >= 0) dragRef.current = { fromIndex, startY: coords.y, overIndex: fromIndex, dragging: false };
  }, [mapData, layersPanelCollapsed, layerToolEnabled]);

  const onMouseMove = useCallback((coords: Point) => {
    const d = dragRef.current;
    if (!d) return;
    let emit = false;
    if (!d.dragging) {
      if (Math.abs(coords.y - d.startY) < DRAG_THRESHOLD) return;
      d.dragging = true;
      emit = true; // show feedback right away once dragging starts
    }
    const layout = computeLayersPanelLayout(CANVAS_WIDTH, currentLayers(), layersPanelCollapsed);
    // The drop gap is a number from 0 to rows.length
    // It's the count of rows whose midpoint is above the cursor
    let gap = layout.rows.length;
    for (let i = 0; i < layout.rows.length; i++) {
      const r = layout.rows[i]!.rowRect;
      if (coords.y < r.y + r.height / 2) { gap = i; break; }
    }
    if (gap !== d.overIndex) { d.overIndex = gap; emit = true; }
    if (emit) setLayerDrag({ fromIndex: d.fromIndex, overIndex: d.overIndex, dragging: true });
  }, [currentLayers, layersPanelCollapsed]);

  const onMouseUp = useCallback(() => {
    const d = dragRef.current;
    dragRef.current = null;
    setLayerDrag(null);
    if (!d?.dragging) return; // just a click, so the caller's click handler selects it
    suppressClickRef.current = true;
    setTimeout(() => { suppressClickRef.current = false; }, 0);
    // Turn the drop gap into a target index once the source is taken out
    let target = d.overIndex;
    if (d.fromIndex < target) target -= 1;
    if (target === d.fromIndex) return; // dropped back where it was
    setMapDataWithHistory(patchOpenDifficulty(diff => {
      const layers = [...(diff.layers || [])];
      if (d.fromIndex < 0 || d.fromIndex >= layers.length) return null;
      const [moved] = layers.splice(d.fromIndex, 1);
      layers.splice(Math.max(0, Math.min(target, layers.length)), 0, moved!);
      return { layers };
    }));
  }, [setMapDataWithHistory]);

  const consumeSuppressedClick = useCallback(() => {
    if (suppressClickRef.current) { suppressClickRef.current = false; return true; }
    return false;
  }, []);

  return { layerDrag, onMouseDown, onMouseMove, onMouseUp, consumeSuppressedClick };
}
