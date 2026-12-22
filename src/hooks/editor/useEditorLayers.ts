// The editor's layers: names and membership are saved in mapData, but which layer is
// active or hidden is session state that resets when you switch difficulty
import { useState, useEffect, useMemo, useCallback } from 'react';
import { getNoteLayer, nextLayerId, DEFAULT_LAYER_ID } from '../../core/systems/editor/compose/layerHelpers';
import { getLayersPanelElementAt } from '../../ui/features/editor/LayersPanelRenderer';
import { CANVAS_WIDTH } from '../../constants/uiConstants';
import { useLayerReorder } from './useLayerReorder';
import { patchOpenDifficulty } from './patchOpenDifficulty';
import type { Point } from '../../constants/ui/editorElements';
import type { EditorMapData, Selection, SetMapData, SetSelection } from '../../core/systems/editor/editorDocument';
import type { LayerToolEnabled } from '../../ui/features/editor/LayersPanelRenderer';
import type { EditorDialogsState } from './useEditorDialogs';

interface EditorLayersOptions {
  mapData: EditorMapData;
  setMapDataWithHistory: SetMapData;
  selectedNotes: Selection;
  setSelectedNotes: SetSelection;
  selectedTypingSections: Selection;
  setSelectedTypingSections: SetSelection;
  dialogs: Pick<EditorDialogsState, 'openNameDialog' | 'closeNameDialog'>;
}

export function useEditorLayers({
  mapData, setMapDataWithHistory, selectedNotes, setSelectedNotes, selectedTypingSections,
  setSelectedTypingSections, dialogs
}: EditorLayersOptions) {
  const { openNameDialog, closeNameDialog } = dialogs;

  const [activeLayerId, setActiveLayerId] = useState<string>(DEFAULT_LAYER_ID);
  const [hiddenLayerIds, setHiddenLayerIds] = useState(() => new Set<string>());
  const [layersPanelCollapsed, setLayersPanelCollapsed] = useState(false);

  useEffect(() => {
    const diff = mapData.difficulties?.[mapData.currentDifficulty];
    setActiveLayerId(diff?.layers?.[0]?.id || DEFAULT_LAYER_ID);
    setHiddenLayerIds(new Set());
    // Only on a difficulty switch, so editing the open difficulty's layers doesn't reset them
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapData.currentDifficulty]);

  const layerToolEnabled = useMemo((): Required<LayerToolEnabled> => {
    const diff = mapData.difficulties?.[mapData.currentDifficulty];
    const layerCount = diff?.layers?.length || 0;
    const hasNoteSelection = selectedNotes.size + selectedTypingSections.size > 0;
    return {
      new: true,
      rename: true,
      selectAll: true,
      move: hasNoteSelection,
      delete: layerCount > 1,
    };
  }, [mapData.difficulties, mapData.currentDifficulty, selectedNotes, selectedTypingSections]);

  const moveSelectionToActiveLayer = useCallback(() => {
    if (selectedNotes.size === 0 && selectedTypingSections.size === 0) return;
    const target = activeLayerId;
    setMapDataWithHistory(patchOpenDifficulty(diff => ({
      composedNotes: (diff.composedNotes || []).map(n => (selectedNotes.has(n.id) ? { ...n, layer: target } : n)),
      typingSections: (diff.typingSections || []).map(s => (selectedTypingSections.has(s.id) ? { ...s, layer: target } : s)),
      // Bursts get selected through selectedNotes, the same as notes
      bursts: (diff.bursts || []).map(b => (selectedNotes.has(b.id) ? { ...b, layer: target } : b)),
    })));
  }, [activeLayerId, selectedNotes, selectedTypingSections, setMapDataWithHistory]);

  const selectAllInActiveLayer = useCallback(() => {
    const diff = mapData.difficulties?.[mapData.currentDifficulty];
    if (!diff) return;
    const noteIds = [...(diff.composedNotes || []), ...(diff.bursts || [])]
      .filter(n => getNoteLayer(n) === activeLayerId).map(n => n.id);
    const sectionIds = (diff.typingSections || []).filter(s => getNoteLayer(s) === activeLayerId).map(s => s.id);
    setSelectedNotes(new Set(noteIds));
    setSelectedTypingSections(new Set(sectionIds));
  }, [mapData, activeLayerId, setSelectedNotes, setSelectedTypingSections]);

  const deleteActiveLayer = useCallback(() => {
    const diff = mapData.difficulties?.[mapData.currentDifficulty];
    if (!diff) return;
    const layers = diff.layers || [];
    if (layers.length <= 1) return;
    const target = activeLayerId;
    const remaining = layers.filter(l => l.id !== target);
    const firstRemaining = remaining[0]?.id || DEFAULT_LAYER_ID;
    setMapDataWithHistory(patchOpenDifficulty(d => ({
      layers: remaining,
      composedNotes: (d.composedNotes || []).filter(n => getNoteLayer(n) !== target),
      typingSections: (d.typingSections || []).filter(s => getNoteLayer(s) !== target),
      bursts: (d.bursts || []).filter(b => getNoteLayer(b) !== target),
    })));
    setActiveLayerId(firstRemaining);
    setHiddenLayerIds(prev => { const next = new Set(prev); next.delete(target); return next; });
    setSelectedNotes(new Set());
    setSelectedTypingSections(new Set());
  }, [mapData, activeLayerId, setMapDataWithHistory, setSelectedNotes, setSelectedTypingSections]);

  const handleCreateLayer = useCallback((name: string) => {
    const trimmed = (name || '').trim();
    if (!trimmed) return;
    const id = nextLayerId(mapData.difficulties?.[mapData.currentDifficulty]?.layers || []);
    setMapDataWithHistory(patchOpenDifficulty(diff => ({
      layers: [...(diff.layers || []), { id, name: trimmed }],
      // The selected notes, bursts and sections get moved into the new layer
      composedNotes: (diff.composedNotes || []).map(n => (selectedNotes.has(n.id) ? { ...n, layer: id } : n)),
      typingSections: (diff.typingSections || []).map(s => (selectedTypingSections.has(s.id) ? { ...s, layer: id } : s)),
      bursts: (diff.bursts || []).map(b => (selectedNotes.has(b.id) ? { ...b, layer: id } : b)),
    })));
    setActiveLayerId(id);
    closeNameDialog();
  }, [mapData, setMapDataWithHistory, selectedNotes, selectedTypingSections, closeNameDialog]);

  const {
    layerDrag, onMouseDown: onLayerDragDown, onMouseMove: onLayerDragMove,
    onMouseUp: onLayerDragUp, consumeSuppressedClick
  } = useLayerReorder({ mapData, layersPanelCollapsed, layerToolEnabled, setMapDataWithHistory });

  const handleLayersPanelClick = useCallback((coords: Point) => {
    if (consumeSuppressedClick()) return true;
    const diff = mapData.difficulties?.[mapData.currentDifficulty];
    if (!diff?.layersEnabled) return false;
    const el = getLayersPanelElementAt(coords.x, coords.y, CANVAS_WIDTH, {
      layers: diff.layers || [],
      collapsed: layersPanelCollapsed,
      toolEnabled: layerToolEnabled,
    });
    if (!el) return false;

    switch (el.type) {
      case 'collapse':
        setLayersPanelCollapsed(c => !c);
        break;
      case 'eye':
        setHiddenLayerIds(prev => {
          const next = new Set(prev);
          if (next.has(el.layerId)) next.delete(el.layerId); else next.add(el.layerId);
          return next;
        });
        break;
      case 'row':
        setActiveLayerId(el.layerId);
        break;
      case 'tool':
        switch (el.tool) {
          case 'new':
            openNameDialog('layer', 'create');
            break;
          case 'rename': {
            const layer = (diff.layers || []).find(l => l.id === activeLayerId);
            openNameDialog('layer', 'rename', { targetId: activeLayerId, text: layer?.name || '' });
            break;
          }
          case 'selectAll':
            selectAllInActiveLayer();
            break;
          case 'move':
            moveSelectionToActiveLayer();
            break;
          case 'delete':
            deleteActiveLayer();
            break;
          default:
            break;
        }
        break;
      default:
        break; // 'panel': use up the click so it doesn't deselect notes
    }
    return true;
  }, [mapData, layersPanelCollapsed, layerToolEnabled, activeLayerId,
      selectAllInActiveLayer, moveSelectionToActiveLayer, deleteActiveLayer, consumeSuppressedClick,
      openNameDialog]);

  return {
    activeLayerId, hiddenLayerIds, layersPanelCollapsed, layerToolEnabled,
    handleCreateLayer, handleLayersPanelClick, layerDrag, onLayerDragDown,
    onLayerDragMove, onLayerDragUp
  };
}

export type EditorLayers = ReturnType<typeof useEditorLayers>;
