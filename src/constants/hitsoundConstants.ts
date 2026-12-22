import type { NoteHitsound } from '../types/notes';

export const SAMPLE_SETS = {
  NORMAL: 'normal',
  SOFT: 'soft',
  DRUM: 'drum'
} as const;

export const HITSOUND_TYPES = {
  NORMAL: 'hitnormal',
  CLAP: 'hitclap',
  WHISTLE: 'hitwhistle',
  FINISH: 'hitfinish'
} as const;
export type HitsoundType = typeof HITSOUND_TYPES[keyof typeof HITSOUND_TYPES];

export const HOLD_LOOP_SOUNDS = {
  NORMAL: 'normal',
  SOFT: 'soft',
  DRUM: 'drum',
  SILENT: 'silent'
} as const;

type HitsoundSounds = Record<HitsoundType, boolean>;

interface TapHitsound {
  sampleSet: string;
  volume: number;
  sounds: HitsoundSounds;
}

interface HoldHitsound {
  sampleSet: string;
  start: { volume: number; sounds: HitsoundSounds };
  hold: { volume: number; loop: string };
  end: { volume: number; sounds: HitsoundSounds };
}

type SectionedHitsound = NoteHitsound & Required<Pick<NoteHitsound, 'start' | 'hold' | 'end'>>;

const DEFAULT_HITSOUND_VOLUME = 100;
export const VOLUME_STEP = 10;

// Whether a note's hitsound is a hold's, with separate start, hold and end parts
// A tap's hitsound is flat instead, with just a volume and sounds
export const isHoldHitsound = (hs: NoteHitsound | null | undefined): hs is SectionedHitsound =>
  hs != null && hs.start !== undefined && hs.hold !== undefined && hs.end !== undefined;

// In order of preference
export const HITSOUND_FORMATS: readonly string[] = ['.wav', '.ogg', '.mp3', '.m4a'];

// osu!'s custom sample number, so `index: 47` plays `normal-hitnormal47.*`
// Anything but a positive whole number means the plain file
export const hitsoundIndexOf = (index: unknown): number =>
  Number.isInteger(index) && (index as number) > 0 ? index as number : 0;

export const getHitsoundBasename = (sampleSet: string, hitsoundType: string, index: unknown = 0): string => {
  const n = hitsoundIndexOf(index);
  return n ? `${sampleSet}-${hitsoundType}${n}` : `${sampleSet}-${hitsoundType}`;
};

const NUMBERED_HITSOUND = new RegExp(
  `^(${Object.values(SAMPLE_SETS).join('|')})-(${Object.values(HITSOUND_TYPES).join('|')})([1-9]\\d*)$`
);

export const isNumberedHitsoundBasename = (basename: string): boolean => NUMBERED_HITSOUND.test(basename);

export const REQUIRED_HITSOUND_BASENAMES: readonly string[] = [
  ...Object.values(SAMPLE_SETS).flatMap(set =>
    Object.values(HITSOUND_TYPES).map(type =>
      getHitsoundBasename(set, type)
    )
  ),
  'normal-sliderslide',
  'soft-sliderslide',
  'drum-sliderslide'
];

export const isLoadableHitsoundBasename = (basename: string): boolean =>
  REQUIRED_HITSOUND_BASENAMES.includes(basename) || isNumberedHitsoundBasename(basename);

// Just the plain hit
const defaultSounds = (): HitsoundSounds => ({
  [HITSOUND_TYPES.NORMAL]: true,
  [HITSOUND_TYPES.CLAP]: false,
  [HITSOUND_TYPES.WHISTLE]: false,
  [HITSOUND_TYPES.FINISH]: false
});

export const createDefaultTapHitsound = (): TapHitsound => ({
  sampleSet: SAMPLE_SETS.NORMAL,
  volume: DEFAULT_HITSOUND_VOLUME,
  sounds: defaultSounds()
});

export const createDefaultHoldHitsound = (sampleSet: string = SAMPLE_SETS.NORMAL): HoldHitsound => ({
  sampleSet,
  start: { volume: DEFAULT_HITSOUND_VOLUME, sounds: defaultSounds() },
  hold: { volume: DEFAULT_HITSOUND_VOLUME, loop: sampleSet },
  end: { volume: DEFAULT_HITSOUND_VOLUME, sounds: defaultSounds() }
});