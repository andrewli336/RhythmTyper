// The client's note shapes, built on shared/types.ts
// Times are in seconds while in memory
import type { Note, TypingSection } from '../../shared/types';

// One hitsound: which sounds play, how loud, and which numbered file (0 means the default)
export interface HitsoundPart {
  volume?: number;
  sounds?: Record<string, boolean>;
  index?: number;
}

// A tap's hitsound is one part, a hold's has a start, a loop and an end
export interface NoteHitsound extends HitsoundPart {
  sampleSet?: string;
  start?: HitsoundPart;
  end?: HitsoundPart;
  hold?: { volume?: number; loop?: string };
}

export interface MapNote extends Note {
  id?: string;
  // The editor layer id (compose/layerHelpers.ts), none meaning the default layer
  layer?: string;
  hitsound?: NoteHitsound;
  // Editor: when it was placed (Date.now()), for the placement animation
  placedAt?: number;
}

export interface MapTypingSection extends TypingSection {
  id?: string;
  layer?: string;
}

export interface TimingPoint {
  id?: string | number;
  // Where this section's grid starts, in seconds
  time: number;
  bpm: number;
  timeSignature?: [number, number];
  // Old maps stored the start here in ms and left time at 0
  // timingUtils.normalizeTimingPoints converts them
  offset?: number;
}

export interface Layer {
  id: string;
  name: string;
}

// An editor bookmark (seconds), only for mapping but saved in the .rtm
export interface Bookmark {
  id?: number | string;
  time: number;
  name?: string;
}
