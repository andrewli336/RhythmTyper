import { hexToRgb, rgbToHex } from './colorUtils';

export interface StarRatingPillOptions {
  fontSize?: number;
  padding?: { x: number; y: number };
  showIcon?: boolean;
  scale?: (v: number) => number;
}

const interpolateColor = (color1: string, color2: string, factor: number): string => {
  const c1 = hexToRgb(color1);
  const c2 = hexToRgb(color2);

  if (!c1 || !c2) return color1;

  const r = Math.round(c1.r + (c2.r - c1.r) * factor);
  const g = Math.round(c1.g + (c2.g - c1.g) * factor);
  const b = Math.round(c1.b + (c2.b - c1.b) * factor);

  return rgbToHex(r, g, b);
};

// An osu!-style spectrum, smoothly blended between stops
export const getDifficultyColor = (stars: number): string => {
  const colorStops = [
    { stars: 0.1, color: '#aaaaaa' },
    { stars: 1.25, color: '#4290fb' },
    { stars: 2.0, color: '#4fc0ff' },
    { stars: 2.5, color: '#4fffd5' },
    { stars: 3.3, color: '#7cff4f' },
    { stars: 4.2, color: '#f6f05c' },
    { stars: 4.9, color: '#ff8068' },
    { stars: 5.8, color: '#ff4e6f' },
    { stars: 6.7, color: '#c645b8' },
    { stars: 7.7, color: '#6563de' },
    { stars: 9.0, color: '#18158e' },
    { stars: 10.0, color: '#000000' }
  ];

  if (stars <= colorStops[0].stars) return colorStops[0].color;

  for (let i = 0; i < colorStops.length - 1; i++) {
    const current = colorStops[i];
    const next = colorStops[i + 1];
    if (stars <= next.stars) {
      return interpolateColor(current.color, next.color, (stars - current.stars) / (next.stars - current.stars));
    }
  }

  return colorStops[colorStops.length - 1].color;
};

const pillLayout = (ctx: CanvasRenderingContext2D, starRating: number, options: StarRatingPillOptions) => {
  const {
    fontSize = 13,
    padding = { x: 8, y: 4 },
    showIcon = true,
    scale = (v: number) => v,
  } = options;

  const scaledFontSize = scale(fontSize);
  const scaledPadding = { x: scale(padding.x), y: scale(padding.y) };
  // The plain system font, to match the loading screen
  const font = `bold ${scaledFontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;
  const ratingText = starRating.toFixed(2);

  ctx.save();
  ctx.font = font;
  const textWidth = ctx.measureText(ratingText).width;
  ctx.restore();

  const iconSize = showIcon ? scaledFontSize : 0;
  const iconSpacing = showIcon ? scale(4) : 0;
  return {
    font, ratingText, showIcon, scaledPadding, iconSize, iconSpacing,
    pillWidth: scaledPadding.x * 2 + textWidth + iconSize + iconSpacing,
    pillHeight: scaledPadding.y * 2 + scaledFontSize,
  };
};

// How wide drawStarRatingPill will draw the pill, for callers that centre it
export const measureStarRatingPill = (ctx: CanvasRenderingContext2D, starRating: number, options: StarRatingPillOptions = {}): number =>
  pillLayout(ctx, starRating, options).pillWidth;

// The star rating pill
// On song select `options.scale` is uiScaling's `s`, and everywhere else it's left at 1
export const drawStarRatingPill = (ctx: CanvasRenderingContext2D | null | undefined, x: number, y: number, starRating: number, options: StarRatingPillOptions = {}): { width: number; height: number } => {
  if (!ctx) return { width: 0, height: 0 };

  const { font, ratingText, showIcon, scaledPadding, iconSize, iconSpacing, pillWidth, pillHeight } = pillLayout(ctx, starRating, options);

  ctx.save();
  ctx.font = font;

  ctx.fillStyle = getDifficultyColor(starRating);
  ctx.beginPath();
  ctx.roundRect(x, y - pillHeight/2, pillWidth, pillHeight, pillHeight/2);
  ctx.fill();

  // Black below 6.5 stars, gold from 6.5
  ctx.fillStyle = starRating >= 6.5 ? '#ffd700' : '#000000';
  ctx.textBaseline = 'middle';
  if (showIcon) {
    ctx.textAlign = 'center';
    ctx.fillText('★', x + scaledPadding.x + iconSize/2, y);
  }
  ctx.textAlign = 'left';
  const textX = x + scaledPadding.x + (showIcon ? iconSize + iconSpacing : 0);
  ctx.fillText(ratingText, textX, y);

  ctx.restore();

  return { width: pillWidth, height: pillHeight };
};
