import { useState, useCallback } from 'react';
import type { RefObject } from 'react';

type PointerLike = { clientX: number; clientY: number };

interface UseCanvasHitTestResult<E> {
  hoveredElement: E | null;
  handleMouseMove: (e: PointerLike) => void;
  handleClick: (e: PointerLike) => void;
}

// Hit testing for canvas hover and clicks
// Returns { hoveredElement, handleMouseMove, handleClick }
export function useCanvasHitTest<E>(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  getElementAtPosition: (x: number, y: number) => E | null,
  onClick: (element: E | null) => void,
): UseCanvasHitTestResult<E> {
  const [hoveredElement, setHoveredElement] = useState<E | null>(null);

  // undefined when there's no canvas, and null when the point doesn't hit anything
  const elementAt = useCallback((e: PointerLike) => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const rect = canvas.getBoundingClientRect();
    return getElementAtPosition(e.clientX - rect.left, e.clientY - rect.top);
  }, [canvasRef, getElementAtPosition]);

  const handleMouseMove = useCallback((e: PointerLike) => {
    const element = elementAt(e);
    if (element === undefined) return;
    setHoveredElement(element);
    canvasRef.current!.style.cursor = element ? 'pointer' : 'default';
  }, [canvasRef, elementAt]);

  const handleClick = useCallback((e: PointerLike) => {
    const element = elementAt(e);
    if (element !== undefined) onClick(element);
  }, [elementAt, onClick]);

  return { hoveredElement, handleMouseMove, handleClick };
}
