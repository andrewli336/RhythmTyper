// Sets up and tears down the event listeners for the map selection screen

import { useEffect, useRef } from 'react';
import type { SelectionScope } from './selectionScope';

interface TouchDrag {
  active: boolean;
  moved: boolean;
  startX: number;
  startY: number;
  lastY: number;
  lastT: number;
  velocity: number;
  flingFrame: number;
}

export const useEventListeners = (s: SelectionScope): void => {
  const { canvasRef, setContextMenu } = s;
  // The handlers live in a ref so the listeners only attach once
  const handlersRef = useRef(s);
  useEffect(() => {
    handlersRef.current = s;
  });

  useEffect(() => {
    const canvasElement = canvasRef.current;
    if (!canvasElement) return;

    const mouseMoveWrapper = (e: MouseEvent) => handlersRef.current.handleMouseMove(e);
    const clickWrapper = (e: MouseEvent) => handlersRef.current.handleClick(e);
    const contextMenuWrapper = (e: MouseEvent) => handlersRef.current.handleContextMenu(e);
    const wheelWrapper = (e: WheelEvent) => handlersRef.current.handleWheel(e);
    const keyDownWrapper = (e: KeyboardEvent) => handlersRef.current.handleKeyDown(e);
    const mouseDownWrapper = (e: MouseEvent) => handlersRef.current.handleMouseDown(e);
    const mouseUpWrapper = (e: MouseEvent) => handlersRef.current.handleMouseUp(e);

    canvasElement.addEventListener('mousemove', mouseMoveWrapper);
    canvasElement.addEventListener('click', clickWrapper);
    canvasElement.addEventListener('contextmenu', contextMenuWrapper);
    canvasElement.addEventListener('wheel', wheelWrapper, { passive: false });
    canvasElement.addEventListener('mouseenter', mouseMoveWrapper);
    canvasElement.addEventListener('mouseover', mouseMoveWrapper);
    canvasElement.addEventListener('mousedown', mouseDownWrapper);
    window.addEventListener('keydown', keyDownWrapper);
    window.addEventListener('mouseup', mouseUpWrapper);

    // A touch drag scrolls through the wheel handler, at most once per frame
    // The handler reads the last render's offset, so two calls between renders would lose one
    let drag: TouchDrag | null = null;
    let pendingDelta = 0;
    let frame = 0;
    const flush = () => {
      frame = 0;
      if (!drag || pendingDelta === 0) return;
      handlersRef.current.handleWheel({
        clientX: drag.startX, clientY: drag.startY, deltaY: pendingDelta, preventDefault() {}
      });
      pendingDelta = 0;
    };
    const queue = (delta: number) => {
      pendingDelta += delta;
      if (!frame) frame = requestAnimationFrame(flush);
    };
    const fling = (velocity: number) => {
      // px per ms, slowing down each frame until it's too slow to see
      const step = () => {
        if (!drag || drag.active || Math.abs(velocity) < 0.05) return;
        queue(velocity * 16);
        velocity *= 0.95;
        drag.flingFrame = requestAnimationFrame(step);
      };
      drag!.flingFrame = requestAnimationFrame(step);
    };
    const pointerDownWrapper = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      if (drag) cancelAnimationFrame(drag.flingFrame);
      drag = {
        active: true, moved: false, startX: e.clientX, startY: e.clientY,
        lastY: e.clientY, lastT: e.timeStamp, velocity: 0, flingFrame: 0
      };
    };
    const pointerMoveWrapper = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !drag?.active) return;
      if (!drag.moved && Math.abs(e.clientY - drag.startY) < 8) return;
      drag.moved = true;
      const delta = drag.lastY - e.clientY;
      const dt = Math.max(1, e.timeStamp - drag.lastT);
      drag.velocity = 0.8 * (delta / dt) + 0.2 * drag.velocity;
      drag.lastY = e.clientY;
      drag.lastT = e.timeStamp;
      queue(delta);
    };
    const pointerUpWrapper = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !drag?.active) return;
      drag.active = false;
      // A finger that rested before lifting shouldn't fling the list
      if (drag.moved && e.timeStamp - drag.lastT < 80) fling(drag.velocity);
    };
    // A drag isn't a tap, so swallow the click a browser might still send for it
    const suppressDragClick = (e: MouseEvent) => {
      if (drag?.moved && !drag.active) {
        drag.moved = false;
        e.stopImmediatePropagation();
      }
    };
    canvasElement.addEventListener('click', suppressDragClick, true);
    canvasElement.addEventListener('pointerdown', pointerDownWrapper);
    canvasElement.addEventListener('pointermove', pointerMoveWrapper);
    canvasElement.addEventListener('pointerup', pointerUpWrapper);
    canvasElement.addEventListener('pointercancel', pointerUpWrapper);

    const closeContextMenu = () => setContextMenu(null);
    window.addEventListener('click', closeContextMenu);

    return () => {
      canvasElement.removeEventListener('mousemove', mouseMoveWrapper);
      canvasElement.removeEventListener('click', clickWrapper);
      canvasElement.removeEventListener('contextmenu', contextMenuWrapper);
      canvasElement.removeEventListener('wheel', wheelWrapper);
      canvasElement.removeEventListener('mouseenter', mouseMoveWrapper);
      canvasElement.removeEventListener('mouseover', mouseMoveWrapper);
      canvasElement.removeEventListener('mousedown', mouseDownWrapper);
      window.removeEventListener('keydown', keyDownWrapper);
      window.removeEventListener('mouseup', mouseUpWrapper);
      window.removeEventListener('click', closeContextMenu);
      canvasElement.removeEventListener('click', suppressDragClick, true);
      canvasElement.removeEventListener('pointerdown', pointerDownWrapper);
      canvasElement.removeEventListener('pointermove', pointerMoveWrapper);
      canvasElement.removeEventListener('pointerup', pointerUpWrapper);
      canvasElement.removeEventListener('pointercancel', pointerUpWrapper);
      cancelAnimationFrame(frame);
      if (drag) cancelAnimationFrame(drag.flingFrame);
    };
    // Both are stable (a ref and a state setter), so the listeners attach once
  }, [canvasRef, setContextMenu]);
};
