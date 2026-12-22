// Hover and click on the fail menu and score screen buttons
// Options are read through a ref, so the listeners attach once each time a screen shows

import { useEffect, useRef } from 'react';
import { getMouseGameCoordinates } from '../../core/rendering/simpleCanvasSetup';
import { buttonAt, type ResultAction, type ResultButtonRects } from '../../ui/features/gameplay/resultButtonsLayout';
import type { RefObject } from 'react';

interface ResultButtonInput {
  show: boolean;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  // Whether the buttons react to hover yet (they fade in)
  hoverable: boolean;
  rects: () => ResultButtonRects;
  onHoverChange: (button: ResultAction | null) => void;
  onPick: (button: ResultAction) => void;
  // Called on every move with the pointer, or null while the buttons can't be hovered
  onMove?: (mouse: { mouseX: number; mouseY: number } | null) => void;
  // Clear the hover when the pointer leaves the canvas
  clearOnLeave?: boolean;
}

export function useResultButtonInput(input: ResultButtonInput): void {
  const latest = useRef(input);
  latest.current = input;
  const { show, canvasRef, onHoverChange } = input;

  useEffect(() => {
    if (!show) {
      onHoverChange(null);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleMouseMove = (event: MouseEvent) => {
      const { hoverable, rects, onMove } = latest.current;
      if (!hoverable) {
        latest.current.onHoverChange(null);
        onMove?.(null);
        canvas.style.cursor = 'default';
        return;
      }
      const mouse = getMouseGameCoordinates(event, canvas);
      const over = buttonAt(rects(), mouse.mouseX, mouse.mouseY);
      latest.current.onHoverChange(over);
      onMove?.(mouse);
      canvas.style.cursor = over ? 'pointer' : 'default';
    };
    const handleMouseLeave = () => {
      if (!latest.current.clearOnLeave) return;
      latest.current.onHoverChange(null);
      canvas.style.cursor = 'default';
    };
    // No extra click padding, because the hit box is resultButtonsLayout.hitRect, the same as hover
    const handleClick = (event: MouseEvent) => {
      const { mouseX, mouseY } = getMouseGameCoordinates(event, canvas);
      const picked = buttonAt(latest.current.rects(), mouseX, mouseY);
      if (picked) latest.current.onPick(picked);
    };

    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('mouseleave', handleMouseLeave);
    canvas.addEventListener('click', handleClick);
    return () => {
      canvas.removeEventListener('mousemove', handleMouseMove);
      canvas.removeEventListener('mouseleave', handleMouseLeave);
      canvas.removeEventListener('click', handleClick);
      canvas.style.cursor = 'default';
    };
  }, [show, canvasRef, onHoverChange]);
}
