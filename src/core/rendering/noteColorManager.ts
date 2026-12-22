// The one place note colours are decided: Selection → Simultaneous → Snap → Skin → Default

import { getSnapColorForNote, isSnapColoringEnabled, isHoldNoteSnapColoringEnabled } from '../systems/editor/timing/snapColorUtils';
import { isNoteSimultaneous, getSimultaneityIndexCached } from '../systems/notes/noteSimultaneity';
import { getColorSkin } from './colorSkinManager';
import { rgbaToCss } from './colorUtils';
import { NoteElement, DEFAULT_COLORS, SELECTION_COLORS } from './noteElements';
import {
  isDefaultSkin, getSimultaneousColor, isSimultaneousEnabled, getTapSkinColor,
  getHoldSkinColor, getHoldOpacity, getApproachThickness
} from './noteSkinPalette';
import type { NoteElementName } from './noteElements';
import type { NoteSkinColors } from './noteSkinPalette';
import type { SkinColors, SkinParser, SkinSource } from './skinParser';
import type { HoldPhase } from './noteApproach';
import type { Note, NoteType } from '../../../shared/types';
import type { TimingPoint } from '../../types/notes';

type TimingPoints = readonly TimingPoint[] | null;
type AllNotes = readonly Note[] | null;

interface NoteColorRequest {
  element: NoteElementName;
  noteType?: NoteType | null;
  key?: string | null;
  noteTime?: number | null;
  noteEndTime?: number | null;
  timingPoints?: TimingPoints;
  allNotes?: AllNotes;
  isSelected?: boolean;
  isActive?: boolean;
  isSimultaneous?: boolean | null;
  skinColors?: SkinColors;
  skinParser?: SkinParser | null;
}

interface HoldColorRequest {
  key?: string | null;
  noteTime?: number | null;
  noteEndTime?: number | null;
  timingPoints?: TimingPoints;
  allNotes?: AllNotes;
  isSelected?: boolean;
  isActive?: boolean;
  isStartSimultaneous?: boolean;
  isEndSimultaneous?: boolean;
  skinColors?: SkinColors;
  skinParser?: SkinParser | null;
  reverseApproach?: boolean;
  phase?: HoldPhase | null;
  catchStart?: boolean;
  catchEnd?: boolean;
}

// One edge of a hold: its colour, and dashed when that end is a catch
interface HoldCueStroke {
  color: string;
  dashed: boolean;
}

interface HoldNoteColors {
  outerStroke: HoldCueStroke;
  innerStroke: HoldCueStroke;
  fillColor: string;
  thickness: number;
  opacity: number;
}

type HoldCue = 'start' | 'end';

export interface FillColor {
  color: string;
  opacity: number;
}

// The note fields the timeline's badge colours read
type BadgeNote = Pick<Note, 'type' | 'key' | 'startTime' | 'endTime'>;

export interface TimelineBadgeColors {
  outline: (note: BadgeNote, time: number) => string;
  holdEnd: (note: BadgeNote) => string;
  holdFill: (note: BadgeNote) => FillColor;
  blockFill: (note: BadgeNote, time: number) => FillColor;
}

interface SkinColorContext {
  noteType: NoteType;
  key: string;
  noteTime?: number | null;
  timingPoints?: TimingPoints;
  allNotes?: AllNotes;
  skinContext: SkinSource | null | undefined;
}

// The editor timeline's key badge colours, matching how gameplay colours the notes
export function timelineBadgeColors(notes: readonly Note[], timingPoints: TimingPoints, { skinColors, skinParser }: NoteSkinColors): TimelineBadgeColors {
  const simultaneous = getSimultaneityIndexCached(notes); // Over all the notes, not just the window
  const colorOf = (note: BadgeNote, element: NoteElementName, noteTime: number, isSimultaneous: boolean) => getNoteColor({
    element,
    noteType: note.type,
    key: note.key,
    noteTime,
    noteEndTime: note.endTime ?? null,
    timingPoints,
    allNotes: notes,
    isSimultaneous,
    skinColors,
    skinParser,
  });
  const colors: TimelineBadgeColors = {
    outline: (note, time) => colorOf(note,
      note.type === 'hold' ? NoteElement.TIMELINE_HOLD_START : NoteElement.TIMELINE_TAP,
      time, simultaneous.has(time)),
    holdEnd: (note) => colorOf(note, NoteElement.TIMELINE_HOLD_END, note.startTime, simultaneous.has(note.endTime)),
    holdFill: (note) => {
      const { fillColor, opacity } = getHoldNoteColors({
        key: note.key,
        noteTime: note.startTime,
        noteEndTime: note.endTime,
        timingPoints,
        allNotes: notes,
        isStartSimultaneous: simultaneous.has(note.startTime),
        isEndSimultaneous: simultaneous.has(note.endTime),
        skinColors,
        skinParser,
      });
      return { color: fillColor, opacity };
    },
    blockFill: (note, time) => (note.type === 'hold'
      ? colors.holdFill(note)
      : { color: colors.outline(note, time), opacity: getHoldOpacity(skinColors) }),
  };
  return colors;
}

function isHoldElement(element: NoteElementName): boolean {
  return element.startsWith('hold_') ||
         element === NoteElement.TIMELINE_HOLD_START ||
         element === NoteElement.TIMELINE_HOLD_END ||
         element === NoteElement.TIMELINE_HOLD_CONNECTING;
}

function isFillElement(element: NoteElementName): boolean {
  return element === NoteElement.HOLD_FILL ||
         element === NoteElement.HOLD_FILL_ACTIVE ||
         element === NoteElement.TIMELINE_HOLD_CONNECTING;
}

// A mine is always this purple, so it never looks like a note you're meant to hit
const MINE_COLOR = '#a855f7';

export function getNoteColor({
  element, noteType = null, key = null, noteTime = null, noteEndTime = null,
  timingPoints = null, allNotes = null, isSelected = false, isActive = false,
  isSimultaneous = null, skinColors = {}, skinParser = null
}: NoteColorRequest): string {
  const isDefSkin = isDefaultSkin(skinColors);
  const isHold = isHoldElement(element);
  const isFill = isFillElement(element);

  let snapTime = noteTime;
  if (element === NoteElement.HOLD_END || element === NoteElement.TIMELINE_HOLD_END) {
    snapTime = noteEndTime;
  }

  if (isSelected) {
    return SELECTION_COLORS[element] || '#ff4444';
  }

  if (noteType === 'mine') return MINE_COLOR;

  // Fills are never simultaneous or snap coloured, only borders and markers
  const simultaneous = isSimultaneous ?? isNoteSimultaneous(noteTime, allNotes);
  if (simultaneous && !isFill && isSimultaneousEnabled(skinColors)) {
    return getSimultaneousColor(skinColors);
  }

  const snapEnabled = isHold ? isHoldNoteSnapColoringEnabled() : isSnapColoringEnabled();
  if (snapEnabled && !isFill) {
    const snapColor = getSnapColorForNote(snapTime, timingPoints, true, allNotes);
    if (snapColor) {
      return snapColor;
    }
  }

  if (!isDefSkin) {
    let skinColor: string | null;
    if (isHold) {
      skinColor = getHoldSkinColor(key, skinColors, skinParser, isActive);
    } else {
      skinColor = getTapSkinColor(key, skinColors, skinParser);
    }
    if (skinColor) {
      return skinColor;
    }
  }

  return DEFAULT_COLORS[element] || '#ffffff';
}

// Each border of a hold is coloured by its own time and whether that end is simultaneous
// The fill is never snap coloured, and only gets the simultaneous colour when both ends are
export function getHoldNoteColors({
  key = null, noteTime = null, noteEndTime = null, timingPoints = null, allNotes = null,
  isSelected = false, isActive = false, isStartSimultaneous = false,
  isEndSimultaneous = false, skinColors = {}, skinParser = null, reverseApproach = false,
  phase = null, catchStart = false, catchEnd = false
}: HoldColorRequest): HoldNoteColors {
  const baseSkinColor = getHoldSkinColor(key, skinColors, skinParser, false);
  const activeSkinColor = getHoldSkinColor(key, skinColors, skinParser, true);
  const baseColor = baseSkinColor || DEFAULT_COLORS[NoteElement.HOLD_START];
  const activeColor = activeSkinColor || DEFAULT_COLORS[NoteElement.HOLD_FILL_ACTIVE];

  let fillColor: string;
  if (isSelected) {
    fillColor = '#ff4444';
  } else if (isStartSimultaneous && isEndSimultaneous && isSimultaneousEnabled(skinColors)) {
    // The draw applies holdOpacity through globalAlpha
    fillColor = getSimultaneousColor(skinColors);
  } else {
    fillColor = isActive ? activeColor : baseColor;
  }

  const startColor = getNoteColor({
    element: NoteElement.HOLD_START,
    key, noteTime, noteEndTime, timingPoints, allNotes,
    isSelected, isSimultaneous: isStartSimultaneous, skinColors, skinParser
  });
  const endColor = getNoteColor({
    element: NoteElement.HOLD_END,
    key, noteTime, noteEndTime, timingPoints, allNotes,
    isSelected, isSimultaneous: isEndSimultaneous, skinColors, skinParser
  });

  const cues = { start: { color: startColor, dashed: catchStart }, end: { color: endColor, dashed: catchEnd } };
  const edges = holdCueEdges(reverseApproach, phase);

  return {
    outerStroke: cues[edges.outer],
    innerStroke: cues[edges.inner],
    fillColor,
    thickness: getApproachThickness(skinColors),
    opacity: getHoldOpacity(skinColors)
  };
}

// Which cue, start or end, each edge of a hold shows
// Reverse approach swaps them, except in the fade after release, which shows the end feedback
export function holdCueEdges(reverseApproach: boolean, phase: HoldPhase | null | undefined): { outer: HoldCue; inner: HoldCue } {
  return reverseApproach
    ? { outer: phase === 'afterRelease' ? 'end' : 'start', inner: 'end' }
    : { outer: 'end', inner: 'start' };
}

// A note part's colour under the gameplay skin
const gameplayNoteColor = (element: NoteElementName, request: Omit<NoteColorRequest, 'element' | 'skinColors' | 'skinParser'>, skinContext: SkinSource | null | undefined) =>
  getNoteColor({
    element, ...request,
    skinColors: skinContext?.getGameplayColors?.() || {},
    skinParser: skinContext?.getSkinData?.().parser,
  });

// For hold-end particles, pass the hold's END time as noteTime
export function getParticleColor({
  noteType, key, noteTime = null, timingPoints = null, allNotes = null, skinContext
}: SkinColorContext): string {
  const element = noteType === 'hold' ? NoteElement.HOLD_PARTICLE : NoteElement.TAP_PARTICLE;
  return gameplayNoteColor(element, { key, noteTime, timingPoints, allNotes }, skinContext);
}

// The hit glow colour
// A hold's end glow passes the END time, so it doesn't take the start's colour
export function resolveHitGlowColor({ noteType, eventType, key, noteTime, noteEndTime, timingPoints, allNotes, skinContext }: {
  noteType: NoteType; eventType: string; key: string; noteTime: number | null | undefined; noteEndTime: number | null | undefined;
  timingPoints: TimingPoints | undefined; allNotes: AllNotes | undefined; skinContext: SkinSource | null | undefined;
}): string {
  const isHoldEnd = noteType === 'hold' && eventType === 'end';
  const checkTime = isHoldEnd ? noteEndTime : noteTime;

  // The glow has its own skin field, separate from the note body's simultaneousNoteColor
  if (checkTime != null && isNoteSimultaneous(checkTime, allNotes)) {
    const { simultaneousNoteGlowColor: simColor, simultaneousNotesEnabled } = getColorSkin();
    if (simultaneousNotesEnabled && simColor && simColor.a > 0) return rgbaToCss(simColor);
  }

  const snapEnabled = noteType === 'hold' ? isHoldNoteSnapColoringEnabled() : isSnapColoringEnabled();
  if (snapEnabled) {
    const snapColor = getSnapColorForNote(checkTime, timingPoints, true, allNotes);
    if (snapColor) {
      return snapColor;
    }
  }

  return gameplayNoteColor(noteType === 'hold' ? NoteElement.HOLD_GLOW : NoteElement.TAP_GLOW, { key }, skinContext);
}
