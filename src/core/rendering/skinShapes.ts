// Note and key outline path builders in every visual.shapeType, with no colour picking
import settingsManager from "../managers/settingsManager";
import type { PathBuilder } from './mineSpikes';

export const SHAPE_TYPES = {
  CIRCLE: 'circle',
  SQUARE: 'square',
  ROUNDED_SQUARE: 'rounded_square',
  HEART: 'heart',
  STAR: 'star',
  HEXAGON: 'hexagon',
  DIAMOND: 'diamond',
  TRIANGLE: 'triangle'
} as const;

type ShapeDrawer = (ctx: PathBuilder, x: number, y: number, radius: number, counterClockwise?: boolean, cornerRadiusPercent?: number | null) => void;

// A closed polygon with `count` vertices around (x, y), the first pointing straight up
const radialPolygon = (ctx: PathBuilder, x: number, y: number, count: number, radiusAt: (i: number) => number) => {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 / count) * i - Math.PI / 2;
    const r = radiusAt(i);
    const px = x + r * Math.cos(angle);
    const py = y + r * Math.sin(angle);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
};

const SHAPE_DRAWERS: Record<string, ShapeDrawer> = {
  [SHAPE_TYPES.CIRCLE]: (ctx, x, y, radius, counterClockwise = false) => {
    ctx.arc(x, y, radius, 0, Math.PI * 2, counterClockwise);
  },

  [SHAPE_TYPES.SQUARE]: (ctx, x, y, radius) => {
    const size = radius * 2;
    const left = x - radius;
    const top = y - radius;

    ctx.rect(left, top, size, size);
  },

  [SHAPE_TYPES.ROUNDED_SQUARE]: (ctx, x, y, radius, counterClockwise = false, cornerRadiusPercent = null) => {
    const cornerRadiusValue = cornerRadiusPercent !== null ? cornerRadiusPercent : settingsManager.get('visual.cornerRadius');
    const cornerRadius = radius * (cornerRadiusValue / 100);
    const size = radius * 2;
    const left = x - radius;
    const top = y - radius;

    if (counterClockwise) {
      // Counter-clockwise for inner holes
      ctx.moveTo(left + cornerRadius, top);
      ctx.quadraticCurveTo(left, top, left, top + cornerRadius);
      ctx.lineTo(left, top + size - cornerRadius);
      ctx.quadraticCurveTo(left, top + size, left + cornerRadius, top + size);
      ctx.lineTo(left + size - cornerRadius, top + size);
      ctx.quadraticCurveTo(left + size, top + size, left + size, top + size - cornerRadius);
      ctx.lineTo(left + size, top + cornerRadius);
      ctx.quadraticCurveTo(left + size, top, left + size - cornerRadius, top);
      ctx.lineTo(left + cornerRadius, top);
    } else {
      ctx.moveTo(left + cornerRadius, top);
      ctx.lineTo(left + size - cornerRadius, top);
      ctx.quadraticCurveTo(left + size, top, left + size, top + cornerRadius);
      ctx.lineTo(left + size, top + size - cornerRadius);
      ctx.quadraticCurveTo(left + size, top + size, left + size - cornerRadius, top + size);
      ctx.lineTo(left + cornerRadius, top + size);
      ctx.quadraticCurveTo(left, top + size, left, top + size - cornerRadius);
      ctx.lineTo(left, top + cornerRadius);
      ctx.quadraticCurveTo(left, top, left + cornerRadius, top);
    }
  },

  [SHAPE_TYPES.HEART]: (ctx, x, y, radius) => {
    const scale = radius / 40;

    // Moved up a bit so it looks centred
    const centerY = y - radius * 0.1;

    ctx.moveTo(
      x,
      centerY - 10 * scale
    );

    ctx.bezierCurveTo(
      x - 25 * scale, centerY - 40 * scale,
      x - 70 * scale, centerY,
      x, centerY + 35 * scale
    );

    ctx.bezierCurveTo(
      x + 70 * scale, centerY,
      x + 25 * scale, centerY - 40 * scale,
      x, centerY - 10 * scale
    );
  },

  // Five points, with the inner vertices at half the radius
  [SHAPE_TYPES.STAR]: (ctx, x, y, radius) => radialPolygon(ctx, x, y, 10, (i) => (i % 2 === 0 ? radius : radius * 0.5)),

  [SHAPE_TYPES.HEXAGON]: (ctx, x, y, radius) => radialPolygon(ctx, x, y, 6, () => radius),

  [SHAPE_TYPES.DIAMOND]: (ctx, x, y, radius) => {
    ctx.moveTo(x, y - radius);
    ctx.lineTo(x + radius, y);
    ctx.lineTo(x, y + radius);
    ctx.lineTo(x - radius, y);
    ctx.closePath();
  },

  [SHAPE_TYPES.TRIANGLE]: (ctx, x, y, radius) => {
    const height = radius * Math.sqrt(3);
    ctx.moveTo(x, y - radius);
    ctx.lineTo(x - radius, y + height/2);
    ctx.lineTo(x + radius, y + height/2);
    ctx.closePath();
  }
};

// No beginPath, so it can be combined into a clip or an evenodd path
export const addShapePathWithType = (ctx: PathBuilder, x: number, y: number, radius: number, shapeType: string, counterClockwise = false, cornerRadiusPercent: number | null = null) => {
  const drawer = SHAPE_DRAWERS[shapeType] || SHAPE_DRAWERS[SHAPE_TYPES.CIRCLE];
  drawer(ctx, x, y, radius, counterClockwise, cornerRadiusPercent);
};

// In the player's shape
export const addShapePath = (ctx: PathBuilder, x: number, y: number, radius: number, counterClockwise = false) =>
  addShapePathWithType(ctx, x, y, radius, settingsManager.get('visual.shapeType'), counterClockwise);

// The catch note dash: sized from the shape's perimeter so exactly 8 dashes fit at any scale
export const drawDashedShape = (ctx: CanvasRenderingContext2D, centerX: number, centerY: number, radius: number) => {
  const shapeType = settingsManager.get('visual.shapeType');
  let perimeter: number;
  switch (shapeType) {
    case 'square':
    case 'rounded_square': perimeter = 8 * radius; break;
    case 'diamond': perimeter = 4 * Math.SQRT2 * radius; break;
    case 'hexagon': perimeter = 6 * radius; break;
    case 'triangle': perimeter = 6.23 * radius; break;
    case 'star': perimeter = 6.64 * radius; break;
    case 'heart': perimeter = 5.2 * radius; break;
    default: perimeter = 2 * Math.PI * radius; break; // Circle
  }
  const dashLen = (perimeter * 0.75) / 8;
  const gapLen = (perimeter * 0.25) / 8;
  // Offset so a gap is centred on the path's start point
  ctx.setLineDash([dashLen, gapLen]);
  ctx.lineDashOffset = dashLen + gapLen / 2;
  drawShape(ctx, centerX, centerY, radius, true, false);
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
};

export const drawShapeWithType = (ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, shapeType: string, isStroke = false, isFill = false, cornerRadiusPercent: number | null = null) => {
  ctx.beginPath();
  addShapePathWithType(ctx, x, y, radius, shapeType, false, cornerRadiusPercent);
  ctx.closePath();
  if (isStroke) ctx.stroke();
  if (isFill) ctx.fill();
};

// In the player's shape
export const drawShape = (ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, isStroke = false, isFill = false) =>
  drawShapeWithType(ctx, x, y, radius, settingsManager.get('visual.shapeType'), isStroke, isFill);
