// The fail menu overlay, drawn into the gameplay canvas

import { useCallback } from 'react';
import { getFont } from '../../../constants/fonts';
import { COLORS } from '../../../constants/uiConstants';
import { getEdgePositions } from "../../../core/rendering/positionUtils";
import { useCanvasDrawSlot } from '../../../hooks/gameplay/useCanvasDrawSlot';
import { resultButtons, type ResultAction } from './resultButtonsLayout';
import { drawResultButton } from './drawResultButton';
import { useResultButtonInput } from '../../../hooks/gameplay/useResultButtonInput';
import type { RefObject } from 'react';
import type { GameplaySession } from '../../../core/services/gameplaySession';

interface FailMenuProps {
  show: boolean;
  animation: number;
  hoveredButton: ResultAction | null;
  onHoverChange: (button: ResultAction | null) => void;
  onRetry: () => void;
  onBackToMenu: () => void;
  testMode?: boolean;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  session: Pick<GameplaySession, 'mode'>;
  songProgress: number;
}

// Higher and slides further than the score screen's buttons, though they share a size
const FAIL_BUTTON_Y = 400;
const FAIL_SLIDE = 30;
const FAIL_SLIDE_FACTOR = 0.2;
// FailMenu's labels sit on an alphabetic baseline, 9px lower
const FAIL_TEXT_OFFSET_Y = 9;

const failButtons = (centerX: number, animation: number, multiplayer: boolean) => resultButtons({
  centerX,
  buttonY: FAIL_BUTTON_Y + ((1 - animation) * FAIL_SLIDE) * FAIL_SLIDE_FACTOR,
  multiplayer,
});

export function FailMenu({
  show, animation, hoveredButton, onHoverChange, onRetry, onBackToMenu, testMode,
  canvasRef, session, songProgress
}: FailMenuProps) {
  const drawFailMenuOverlay = useCallback((ctx: CanvasRenderingContext2D) => {
    if (!show || animation <= 0) return;

    const animProgress = animation;

    ctx.save();

    ctx.globalAlpha = animProgress;

    const slideOffset = (1 - animProgress) * 30; // Slides up from 30px below

    const positions = getEdgePositions();
    ctx.fillStyle = '#ff0000'; // Red, since it's a fail
    ctx.font = getFont(64, 'bold');
    ctx.textAlign = 'center';
    ctx.fillText('Failed', positions.center.x, 250 + slideOffset);

    ctx.fillStyle = COLORS.textSecondary;
    ctx.font = getFont(28);
    ctx.fillText(`Song progress: ${songProgress}%`, positions.center.x, 320 + slideOffset);

    const buttonDelay = Math.max(0, (animProgress - 0.3) / 0.7);
    ctx.globalAlpha = buttonDelay;

    const isMultiplayer = session.mode === 'multiplayer';
    const rects = failButtons(positions.center.x, animProgress, isMultiplayer);
    const paint = (action: ResultAction, label: string) => drawResultButton(ctx, {
      rect: rects[action]!,
      label,
      isHovered: hoveredButton === action,
      textOffsetY: FAIL_TEXT_OFFSET_Y,
    });

    if (isMultiplayer) {
      paint('menu', 'Back to room');
    } else {
      paint('retry', 'Retry');
      paint('menu', testMode ? 'Back to editor' : 'Back to menu');
    }

    ctx.restore();
  }, [show, animation, testMode, hoveredButton, session, songProgress]);

  useCanvasDrawSlot(canvasRef, '_drawFailMenuOverlay', drawFailMenuOverlay, show);

  useResultButtonInput({
    show, canvasRef, onHoverChange, clearOnLeave: true,
    hoverable: animation >= 0.5,
    rects: () => failButtons(getEdgePositions().center.x, animation, session.mode === 'multiplayer'),
    onPick: (button) => (button === 'retry' ? onRetry() : onBackToMenu()),
  });

  return null;
}
