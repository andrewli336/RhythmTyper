// Sizes and draws the editor canvas, and attaches its listeners once on mount
// The render function and handlers are read through refs, so nothing re-attaches
import { useEffect, useRef } from 'react';
import { isFullscreen } from '../../lib/utils/ui/fullscreen';
import { setupSimpleCanvas, getGameCoords } from '../../core/rendering/simpleCanvasSetup';
import { gameLoop } from '../../core/managers/gameLoop';
import type { Point } from '../../constants/ui/editorElements';

// The canvas's listeners (useEditorEventHandlers)
interface EditorCanvasHandlers {
  handleMouseMove: (e: MouseEvent) => void;
  handleClick: (e: MouseEvent) => void;
  handleContextMenu: (e: MouseEvent) => void;
  handleDoubleClick: (e: MouseEvent) => void;
  handleMouseDown: (e: MouseEvent) => void;
  handleMouseUp: (e: MouseEvent) => void;
  handleDragOver: (e: DragEvent) => void;
  handleDrop: (e: DragEvent) => void;
  handleWheel: (e: WheelEvent) => void;
}

// The Layers panel's row drag (useLayerReorder)
interface LayerDrag {
  down: (coords: Point) => void;
  move: (coords: Point) => void;
  up: () => void;
}

interface EditorCanvasOptions {
  canvasRef: { current: HTMLCanvasElement | null };
  render: () => void;
  syncVideo: () => void;
  showTestGameplay: boolean;
  handlers: EditorCanvasHandlers;
  layerDrag: LayerDrag;
}

type Listener = [EventTarget, string, EventListener, AddEventListenerOptions?];

export function useEditorCanvas({ canvasRef, render, syncVideo, showTestGameplay, handlers, layerDrag }: EditorCanvasOptions) {
  const renderRef = useRef(render);
  renderRef.current = render;
  const syncVideoRef = useRef(syncVideo);
  syncVideoRef.current = syncVideo;
  const showTestGameplayRef = useRef(false);
  showTestGameplayRef.current = showTestGameplay;
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const layerDragRef = useRef(layerDrag);
  layerDragRef.current = layerDrag;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = setupSimpleCanvas(canvas, isFullscreen());
    if (!ctx) return;

    const resize = () => setupSimpleCanvas(canvas, isFullscreen());

    gameLoop.subscribe('editor', () => {
      // Test-play covers the canvas
      if (showTestGameplayRef.current) return;
      syncVideoRef.current();
      renderRef.current();
    }, 100); // Priority 100, so it runs after audio processing
    gameLoop.start();

    const handler = (name: keyof EditorCanvasHandlers) => (e: Event) => (handlersRef.current[name] as (e: Event) => void)(e);
    // Order matters because the main handler runs first, and mouseup is on window so it
    // still fires off the canvas
    const listeners: Listener[] = [
      [canvas, 'mousemove', handler('handleMouseMove')],
      [canvas, 'click', handler('handleClick')],
      [canvas, 'contextmenu', handler('handleContextMenu')],
      [canvas, 'dblclick', handler('handleDoubleClick')],
      [canvas, 'mousedown', handler('handleMouseDown')],
      [canvas, 'mousedown', (e) => layerDragRef.current.down(getGameCoords(e as MouseEvent, canvas))],
      [canvas, 'mousemove', (e) => layerDragRef.current.move(getGameCoords(e as MouseEvent, canvas))],
      [window, 'mouseup', handler('handleMouseUp')],
      [window, 'mouseup', () => layerDragRef.current.up()],
      [canvas, 'dragover', handler('handleDragOver')],
      [canvas, 'drop', handler('handleDrop')],
      [canvas, 'wheel', handler('handleWheel'), { passive: false }],
      [window, 'resize', resize],
    ];
    for (const [target, type, fn, options] of listeners) target.addEventListener(type, fn, options);

    return () => {
      gameLoop.unsubscribe('editor');
      for (const [target, type, fn] of listeners) target.removeEventListener(type, fn);
    };
  }, [canvasRef]); // it's a ref, so this only runs once
}
