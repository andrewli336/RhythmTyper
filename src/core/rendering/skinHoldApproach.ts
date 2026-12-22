// Hold approach rings, on letter keys and on the spacebar
// The Hidden fades come from noteApproach, except the gradient on a letter key's band
import settingsManager from "../managers/settingsManager";
import { getHoldNoteColors } from './noteColorManager';
import { colorWithAlpha } from './colorUtils';
import { addShapePathWithType, drawShapeWithType, drawDashedShape } from './skinShapes';
import { CATCH_DASH, SELECTION_DASH, addSpacebarCapsulePath } from './skinApproach';
import { holdApproachPlan } from '../systems/notes/holdApproachPlan';
import type { HoldApproach, HoldPhase } from './noteApproach';
import type { SkinColors, SkinParser } from './skinParser';
import type { Note } from '../../../shared/types';
import type { TimingPoint } from '../../types/notes';

interface HoldApproachDrawArgs {
  x: number;
  y: number;
  keySize: number;
  holdProps: HoldApproach;
  isActive?: boolean;
  skinColors?: SkinColors;
  noteKey?: string | null;
  skinParser?: SkinParser | null;
  reverseApproach?: boolean;
  showSelectionOutline?: boolean;
  isStartSimultaneous?: boolean;
  isEndSimultaneous?: boolean;
  timingPoints?: readonly TimingPoint[] | null;
  noteStartTime?: number | null;
  noteEndTime?: number | null;
  allNotes?: readonly Note[] | null;
  catchStart?: boolean;
  catchEnd?: boolean;
}

interface SpacebarHoldApproachDrawArgs extends HoldApproachDrawArgs {
  width: number;
  height: number;
}

// strokeAt(scale) draws the shape at that scale, and a null or 0 innerScale skips the inner ring
const drawHoldSelectionOutline = (
  ctx: CanvasRenderingContext2D, opacity: number, strokeAt: (scale: number) => void, outerScale: number,
  innerScale: number | null, innerThreshold = 0.1
) => {
  const inner = Math.abs(innerScale ?? 0);
  const showInner = inner > innerThreshold;
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.strokeStyle = '#ff4444';
  ctx.lineWidth = 4;
  ctx.setLineDash(SELECTION_DASH);
  strokeAt(outerScale);
  if (showInner) strokeAt(inner);
  ctx.shadowColor = '#ff4444';
  ctx.shadowBlur = 15;
  ctx.strokeStyle = '#ff6666';
  ctx.lineWidth = 2;
  ctx.setLineDash([]);
  strokeAt(outerScale);
  if (showInner) strokeAt(inner);
  ctx.restore();
};

// Priority: selection → simultaneous (per border) → snap → skin → default
const holdColors = (a: HoldApproachDrawArgs, phase: HoldPhase) => getHoldNoteColors({
  key: a.noteKey, noteTime: a.noteStartTime, noteEndTime: a.noteEndTime, timingPoints: a.timingPoints,
  allNotes: a.allNotes, isSelected: a.showSelectionOutline, isActive: a.isActive,
  isStartSimultaneous: a.isStartSimultaneous, isEndSimultaneous: a.isEndSimultaneous,
  skinColors: a.skinColors, skinParser: a.skinParser, reverseApproach: a.reverseApproach,
  phase, catchStart: a.catchStart, catchEnd: a.catchEnd,
});

export const drawSpacebarHoldApproach = (ctx: CanvasRenderingContext2D, args: SpacebarHoldApproachDrawArgs) => {
  const { x, y, width, height, keySize, holdProps, reverseApproach = false, showSelectionOutline = false } = args;
  if (!holdProps.shouldShow || holdProps.opacity <= 0) return;

  const centerX = x + width / 2;
  const centerY = y + height / 2;
  const { outerStroke, innerStroke, fillColor, thickness, opacity: holdOpacity } = holdColors(args, holdProps.phase);

  ctx.save();

  // Scaled by adding, so the band stays the same thickness all the way round
  const addCapsulePath = (scale: number) =>
    addSpacebarCapsulePath(ctx, centerX, centerY, width, height, keySize, scale);

  const strokeCapsule = (scale: number) => {
    ctx.beginPath();
    addCapsulePath(scale);
    ctx.stroke();
  };

  // The band's Hidden fade is flat, since a radial gradient can't follow a capsule this stretched
  const plan = holdApproachPlan(holdProps, reverseApproach);

  if (plan.fill) {
    // An evenodd fill avoids an expensive ctx.clip()
    ctx.beginPath();
    addCapsulePath(plan.outer);
    if (plan.hole > 0) addCapsulePath(plan.hole);
    ctx.globalAlpha = holdProps.opacity * holdOpacity * plan.fill.fade;
    ctx.fillStyle = fillColor;
    ctx.fill('evenodd');
  }

  // Set globalAlpha before the dash split, so dashed (catch) and solid strokes fade the same
  ctx.lineWidth = thickness;
  for (const ring of plan.rings) {
    const stroke = ring.edge === 'inner' ? innerStroke : outerStroke;
    ctx.globalAlpha = holdProps.opacity * ring.fade;
    if (stroke.dashed) ctx.setLineDash(CATCH_DASH);
    ctx.strokeStyle = stroke.color;
    strokeCapsule(ring.scale);
    if (stroke.dashed) ctx.setLineDash([]);
  }

  if (showSelectionOutline) {
    drawHoldSelectionOutline(ctx, holdProps.opacity, strokeCapsule, plan.selection[0], plan.selection[1] ?? 0);
  }

  ctx.restore();
};

// Times are in seconds
export const drawHoldNoteApproachWithSkin = (ctx: CanvasRenderingContext2D, args: HoldApproachDrawArgs) => {
  const { x, y, keySize, holdProps, reverseApproach = false, showSelectionOutline = false } = args;
  if (!holdProps.shouldShow || holdProps.opacity <= 0) return;

  const centerX = x + keySize/2;
  const centerY = y + keySize/2;
  const baseRadius = keySize / 2;
  const { outerStroke, innerStroke, fillColor, thickness, opacity: holdOpacity } = holdColors(args, holdProps.phase);

  ctx.save();

  const shapeType = settingsManager.get('visual.shapeType');
  const hiddenEnabled = settingsManager.get('visual.hiddenApproach');
  const hiddenFadePoint = hiddenEnabled ? settingsManager.get('visual.hiddenFadePoint') : 0;
  const strokeShape = (radius: number) => drawShapeWithType(ctx, centerX, centerY, radius, shapeType, true, false);
  // The fades come from holdProps, shared with the spacebar drawer and the appearing-key opacity
  const strokeRing = (radius: number, { color, dashed }: { color: string; dashed: boolean }, fade: number) => {
    ctx.globalAlpha = holdProps.opacity * fade;
    ctx.strokeStyle = color;
    if (dashed) drawDashedShape(ctx, centerX, centerY, radius);
    else strokeShape(radius);
  };
  // Opaque at the centre, transparent at `radius`
  const centreFade = (radius: number) => {
    const gradient = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, radius);
    gradient.addColorStop(0, fillColor);
    gradient.addColorStop(1, colorWithAlpha(fillColor, 0));
    return gradient;
  };

  const outerRadius = baseRadius * Math.max(0.1, Math.min(20.0, holdProps.outerRadius));
  // In reverse mode, a negative inner radius is the mask radius
  const innerRadius = baseRadius * (holdProps.innerRadius < 0 ?
    holdProps.innerRadius : // Negative values stay as they are, for masking
    Math.max(0.0, Math.min(20.0, holdProps.innerRadius))); // Positive values get clamped

  if (reverseApproach) {
    // A negative innerRadius means it's the mask radius
    if (holdProps.innerRadius < 0) {
      const maskRadius = baseRadius * Math.abs(holdProps.innerRadius);

      // An evenodd fill avoids an expensive ctx.clip()
      ctx.beginPath();
      addShapePathWithType(ctx, centerX, centerY, outerRadius, shapeType, false);
      if (maskRadius > 0) {
        addShapePathWithType(ctx, centerX, centerY, maskRadius, shapeType, true);
      }
      ctx.globalAlpha = holdProps.opacity * holdOpacity;
      ctx.fillStyle = hiddenEnabled && outerRadius > 0 ? centreFade(baseRadius * hiddenFadePoint) : fillColor;
      ctx.fill('evenodd');

      ctx.lineWidth = thickness;
      strokeRing(outerRadius, outerStroke, holdProps.hiddenOuter);
      if (maskRadius > baseRadius * 0.1) strokeRing(maskRadius, innerStroke, holdProps.hiddenInner);
    } else {
      if (holdProps.phase !== 'afterRelease') {
        ctx.globalAlpha = holdProps.opacity * holdOpacity;
        ctx.fillStyle = hiddenEnabled && outerRadius > 0 ? centreFade(baseRadius * hiddenFadePoint) : fillColor;
        drawShapeWithType(ctx, centerX, centerY, outerRadius, shapeType, false, true);
      }

      ctx.lineWidth = thickness;
      strokeRing(outerRadius, outerStroke, holdProps.hiddenOuter);
    }

    if (showSelectionOutline) {
      const maskRadius = holdProps.innerRadius < 0 ? baseRadius * Math.abs(holdProps.innerRadius) : 0;
      drawHoldSelectionOutline(ctx, holdProps.opacity, strokeShape, outerRadius, maskRadius, baseRadius * 0.1);
    }
  } else {
    // An evenodd fill avoids an expensive ctx.clip()
    if (holdProps.phase !== 'afterRelease') {
      ctx.beginPath();
      addShapePathWithType(ctx, centerX, centerY, outerRadius, shapeType, false);
      if (innerRadius > 0.1) {
        addShapePathWithType(ctx, centerX, centerY, innerRadius, shapeType, true);
      }
      ctx.globalAlpha = holdProps.opacity * holdOpacity;
      if (hiddenEnabled && outerRadius > 0) {
        const hiddenStartScale = settingsManager.get('visual.approachCircleStartScale');
        const fadeRadius = baseRadius * (hiddenStartScale * (1 - hiddenFadePoint) + hiddenFadePoint);
        const gradient = ctx.createRadialGradient(centerX, centerY, fadeRadius, centerX, centerY, hiddenStartScale * baseRadius);
        gradient.addColorStop(0, colorWithAlpha(fillColor, 0));
        gradient.addColorStop(1, fillColor);
        ctx.fillStyle = gradient;
      } else {
        ctx.fillStyle = fillColor;
      }
      ctx.fill('evenodd');
    }

    ctx.lineWidth = thickness;

    // The outer (end cue) goes last, since it closes onto the inner at release and must stay visible
    if (innerRadius > baseRadius * 0.1) strokeRing(innerRadius, innerStroke, holdProps.hiddenInner);
    strokeRing(outerRadius, outerStroke, holdProps.hiddenOuter);

    if (showSelectionOutline) {
      drawHoldSelectionOutline(ctx, holdProps.opacity, strokeShape, outerRadius, innerRadius, baseRadius * 0.1);
    }
  }

  ctx.restore();
};
