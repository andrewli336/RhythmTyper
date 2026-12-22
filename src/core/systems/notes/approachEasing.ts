// Approach circle easings, each with f(0) = 0 and f(1) = 1 so circles land on time
// Only backOut leaves the 0 to 1 range, and noteApproach floors radii at 0 because a negative
// radius throws in canvas

// The only curve that needs the song's tempo
export const STEPPED_EASING = 'stepped';

type Easing = (t: number) => number;

const EASINGS: Record<string, Easing> = {
  linear: t => t,

  cubicIn: t => t ** 3,
  cubicOut: t => 1 - (1 - t) ** 3,
  cubicInOut: t => (t < 0.5 ? 4 * t ** 3 : 1 - ((-2 * t + 2) ** 3) / 2),

  expoIn: t => (t === 0 ? 0 : 2 ** (10 * t - 10)),
  expoOut: t => (t === 1 ? 1 : 1 - 2 ** (-10 * t)),
  expoInOut: t => {
    if (t === 0) return 0;
    if (t === 1) return 1;
    return t < 0.5 ? (2 ** (20 * t - 10)) / 2 : (2 - 2 ** (-20 * t + 10)) / 2;
  },

  // None dip below 0, and only backOut goes above 1
  bounceOut: t => {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  },
  // c1 is 3.0 rather than the usual 1.70158, so it peaks at 1.25
  // That's half a key at the default start scale
  backOut: t => 1 + 4.0 * (t - 1) ** 3 + 3.0 * (t - 1) ** 2,
  // Floors rather than ceils, since ceil would reach 1.0 early
  // This is only the fallback, because beatGrid makes the steps when there's timing data
  [STEPPED_EASING]: t => Math.floor(t * 3) / 3,
};

// The one list that both the settings schema's `options` and the dropdown use
export const APPROACH_EASING_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'linear', label: 'Linear' },

  { value: 'cubicIn', label: 'Ease-in (cubic)' },
  { value: 'cubicOut', label: 'Ease-out (cubic)' },
  { value: 'cubicInOut', label: 'Ease-in-out (cubic)' },

  { value: 'expoIn', label: 'Ease-in (exponential)' },
  { value: 'expoOut', label: 'Ease-out (exponential)' },
  { value: 'expoInOut', label: 'Ease-in-out (exponential)' },

  { value: 'bounceOut', label: 'Ease-out (bounce)' },
  { value: 'backOut', label: 'Ease-out (spring)' },
  { value: STEPPED_EASING, label: 'Metronome' },
];

export const APPROACH_EASING_IDS = APPROACH_EASING_OPTIONS.map(o => o.value);

const EASING_ID_SET = new Set(APPROACH_EASING_IDS);

// Saved settings aren't checked again on load, so an id we've removed falls back to Linear
export const resolveApproachEasingId = (id: string): string => (EASING_ID_SET.has(id) ? id : 'linear');

export const applyApproachEasing = (t: number, easingId: string): number => {
  const fn = EASINGS[easingId];
  if (!fn || fn === EASINGS.linear) return t;
  return fn(Math.max(0, Math.min(1, t)));
};
