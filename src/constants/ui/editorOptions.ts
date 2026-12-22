// The editor's option lists: map languages, the default metronome, and snap divisors

import * as SharedLanguages from '../../../shared/languages';

export const LANGUAGE_OPTIONS = SharedLanguages.LANGUAGES;

export const METRONOME = {
  defaultVolume: 0.9,
};

// The playback speed slider's range, and the rates it snaps to and marks
export const PLAYBACK_SPEED = Object.freeze({
  min: 0.25,
  max: 2.0,
  commonRates: Object.freeze([0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 2.0]),
});

// Beat divisors
interface SnapInterval {
  divisor: number;
  label: string;
}

export const SNAP_INTERVALS: readonly SnapInterval[] = [
  { divisor: 1, label: '1/1' },
  { divisor: 2, label: '1/2' },
  { divisor: 3, label: '1/3' },
  { divisor: 4, label: '1/4' },
  { divisor: 6, label: '1/6' },
  { divisor: 8, label: '1/8' },
  { divisor: 12, label: '1/12' },
  { divisor: 16, label: '1/16' },
  { divisor: 32, label: '1/32' }
];
