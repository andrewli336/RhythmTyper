// The one place the typing section's text box is laid out, so hit-testing lines up with drawing
import { CANVAS_WIDTH, COLORS } from '../../constants/uiConstants';
import { getFont } from '../../constants/fonts';
import { wrapText, wrapTextWithStates, calculateMultiLineHeight } from '../../lib/utils/ui/textUtils';
import { colorWithAlpha } from './colorUtils';
import type { Rect } from '../../constants/ui/editorElements';

type CharState = { char: string };

interface TypingTextLayout<T extends CharState = CharState> {
  lines: string[] | T[][];
  lineWidths: number[];
  maxLineWidth: number;
  lineHeight: number;
  firstLineY: number;
  textX: number;
  bg: Rect;
  bottom: number;
}

interface TypingTextBoxStyle {
  fillStyle?: string | CanvasGradient | null;
  strokeStyle?: string;
}

export const TYPING_TEXT_STYLE = {
  fontSize: 54,
  padding: 24,
  lineSpacing: 1.2,
  baseTextY: 340, // The vertical centre of the box, above the keyboard overlay
};

// Sets the measuring font and alignment on ctx, which callers then draw with
export function layoutTypingText<T extends CharState>(ctx: CanvasRenderingContext2D, textOrStates: string | readonly T[]): TypingTextLayout<T> {
  const { fontSize, padding, lineSpacing, baseTextY } = TYPING_TEXT_STYLE;

  ctx.font = getFont(fontSize, 'bold');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const maxWidth = CANVAS_WIDTH - (padding * 4); // Leave some room on the sides
  const isStates = Array.isArray(textOrStates);
  const lines: string[] | T[][] = isStates
    ? wrapTextWithStates(ctx, textOrStates as readonly T[], maxWidth)
    : wrapText(ctx, textOrStates as string, maxWidth);

  // Plain text is measured as a whole line, and coloured characters one by one,
  // matching how each is drawn
  const lineWidths = (lines as (string | T[])[]).map(line => isStates
    ? (line as T[]).reduce((sum, cs) => sum + ctx.measureText(cs.char).width, 0)
    : ctx.measureText(line as string).width);
  const maxLineWidth = lineWidths.length ? Math.max(...lineWidths) : 0;

  // totalTextHeight runs centre to centre, so add the font size for the glyphs
  const totalTextHeight = calculateMultiLineHeight(lines.length, fontSize, lineSpacing);
  const visualTextHeight = totalTextHeight + fontSize;

  const bgWidth = maxLineWidth + padding * 2;
  const bgHeight = visualTextHeight + padding * 2;
  const textX = CANVAS_WIDTH / 2;
  const bg = {
    x: textX - bgWidth / 2,
    y: baseTextY - bgHeight / 2,
    width: bgWidth,
    height: bgHeight,
  };

  return {
    lines,
    lineWidths,
    maxLineWidth,
    lineHeight: fontSize * lineSpacing,
    firstLineY: baseTextY - totalTextHeight / 2,
    textX,
    bg,
    bottom: bg.y + bg.height,
  };
}

// Respects the caller's globalAlpha, with the slate gradient as the default fill
export function drawTypingTextBox(
  ctx: CanvasRenderingContext2D, layout: Pick<TypingTextLayout, 'bg'>,
  { fillStyle = null, strokeStyle = colorWithAlpha(COLORS.primary, 0.6) }: TypingTextBoxStyle = {}
) {
  const { bg } = layout;

  if (fillStyle) {
    ctx.fillStyle = fillStyle;
  } else if (ctx.createLinearGradient) {
    const gradient = ctx.createLinearGradient(bg.x, bg.y, bg.x, bg.y + bg.height);
    gradient.addColorStop(0, 'rgba(15, 23, 42, 0.95)'); // slate-900
    gradient.addColorStop(1, 'rgba(30, 41, 59, 0.9)');  // slate-800
    ctx.fillStyle = gradient;
  } else {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
  }

  ctx.beginPath();
  ctx.roundRect(bg.x, bg.y, bg.width, bg.height, 12);
  ctx.fill();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = 2;
  ctx.stroke();
}
