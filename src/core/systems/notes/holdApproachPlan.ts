// Which parts of a hold's approach get drawn, in scales of any shape, read by every drawer and the
// editor's click test so a click lands on what's drawn

import type { HoldApproachProps as HoldApproachResult } from '../../rendering/noteApproach';

const MAX_SCALE = 20;
// An inner shape smaller than this doesn't draw a ring
const MIN_RING = 0.1;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

// The parts of calculateHoldNoteApproach's result the plan reads
type HoldApproachProps = Pick<HoldApproachResult, 'outerRadius' | 'innerRadius' | 'hiddenOuter' | 'hiddenInner' | 'phase'>;

interface HoldRing {
  edge: 'outer' | 'inner';
  scale: number;
  fade: number;
}

interface HoldApproachPlan {
  outer: number;
  hole: number;
  fill: { fade: number } | null;
  rings: HoldRing[];
  selection: number[];
}

export function holdApproachPlan(props: HoldApproachProps, reverse: boolean): HoldApproachPlan {
  const { hiddenOuter, hiddenInner, phase } = props;
  const outer = clamp(props.outerRadius, 0.1, MAX_SCALE);
  // In reverse, a negative inner radius is a mask the band is hollowed out to
  // Otherwise the inner part in reverse is a solid shape
  const masked = reverse && props.innerRadius < 0;
  const solid = reverse && !masked;
  const inner = masked ? Math.abs(props.innerRadius) : clamp(props.innerRadius, 0, MAX_SCALE);
  const innerRing = !solid && inner > MIN_RING;

  // The band's flat Hidden fade is the average of its edges' fades, which are both linear in scale
  // A solid shape's inner edge is at scale 0
  const fade = solid ? (1 + hiddenOuter) / 2 : (hiddenOuter + hiddenInner) / 2;
  const outerRing: HoldRing = { edge: 'outer', scale: outer, fade: hiddenOuter };
  const innerRingDraw: HoldRing = { edge: 'inner', scale: inner, fade: hiddenInner };
  // The end cue is drawn last so it shows where the two meet
  // That's the outer ring normally, and the mask in reverse
  const rings = !innerRing ? [outerRing] : masked ? [outerRing, innerRingDraw] : [innerRingDraw, outerRing];

  return {
    outer,
    hole: solid ? 0 : masked ? inner : innerRing ? inner : 0,
    fill: masked || phase !== 'afterRelease' ? { fade } : null,
    rings,
    selection: innerRing ? [outer, inner] : [outer],
  };
}
