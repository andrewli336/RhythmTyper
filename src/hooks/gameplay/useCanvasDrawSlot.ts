// Registers a draw function on the gameplay canvas under a named slot (the render
// loop calls canvas._drawX(ctx) every frame)

import { useEffect } from 'react';
import type { RefObject } from 'react';
import type { GameCanvasContext } from '../../core/rendering/simpleCanvasSetup';

// The slots the render loop draws (useGameplayRenderer), in the order it draws them
type DrawSlotName =
  | '_drawJudgmentPopups' | '_renderNotesAndKeyboard' | '_drawParticles' | '_drawBreakUI'
  | '_drawBreakSectionUI' | '_drawGameLeaderboard' | '_drawGameInfo'
  | '_drawScoreScreenOverlay' | '_drawFailMenuOverlay';

type DrawSlotFn = (ctx: GameCanvasContext) => void;

// The gameplay canvas, with the draw functions registered on it
export type GameplayCanvas = HTMLCanvasElement & { [K in DrawSlotName]?: DrawSlotFn | null };

export function useCanvasDrawSlot(
  canvasRef: RefObject<GameplayCanvas | null>,
  slotName: DrawSlotName,
  drawFn: DrawSlotFn,
  show = true,
  { requireShow = true }: { requireShow?: boolean } = {},
): void {
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || (requireShow && !show)) return;
    canvas[slotName] = drawFn;
    return () => {
      canvas[slotName] = null;
    };
  }, [drawFn, show, canvasRef, slotName, requireShow]);
}
