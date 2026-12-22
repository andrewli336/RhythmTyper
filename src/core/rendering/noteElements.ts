// The note parts you can ask a colour for, with their default and selection colours

export const NoteElement = {
  // Tap note parts
  TAP_APPROACH: 'tap_approach',
  TAP_GLOW: 'tap_glow',
  TAP_PARTICLE: 'tap_particle',

  // Hold note parts
  HOLD_START: 'hold_start',
  HOLD_END: 'hold_end',
  HOLD_FILL: 'hold_fill',
  HOLD_FILL_ACTIVE: 'hold_fill_active',
  HOLD_GLOW: 'hold_glow',
  HOLD_PARTICLE: 'hold_particle',

  // Timeline parts (editor)
  TIMELINE_TAP: 'timeline_tap',
  TIMELINE_HOLD_START: 'timeline_hold_start',
  TIMELINE_HOLD_END: 'timeline_hold_end',
  TIMELINE_HOLD_CONNECTING: 'timeline_hold_connecting'
} as const;

export type NoteElementName = typeof NoteElement[keyof typeof NoteElement];

// The default colour for each part
export const DEFAULT_COLORS: Record<NoteElementName, string> = {
  [NoteElement.TAP_APPROACH]: 'rgba(0, 217, 255, 1)',      // Cyan
  [NoteElement.TAP_GLOW]: 'rgba(0, 217, 255, 1)',
  [NoteElement.TAP_PARTICLE]: '#00d9ff',
  [NoteElement.HOLD_START]: 'rgba(255, 0, 255, 1)',        // Magenta
  [NoteElement.HOLD_END]: 'rgba(255, 0, 255, 1)',
  [NoteElement.HOLD_FILL]: 'rgba(255, 0, 255, 0.6)',
  [NoteElement.HOLD_FILL_ACTIVE]: 'rgba(255, 0, 255, 0.8)',
  [NoteElement.HOLD_GLOW]: 'rgba(255, 0, 255, 1)',
  [NoteElement.HOLD_PARTICLE]: '#ff00ff',
  [NoteElement.TIMELINE_TAP]: '#00d9ff',
  [NoteElement.TIMELINE_HOLD_START]: '#ff00ff',
  [NoteElement.TIMELINE_HOLD_END]: '#ff00ff',
  [NoteElement.TIMELINE_HOLD_CONNECTING]: 'rgba(255, 0, 255, 0.6)'
};

// Selection colours (editor)
export const SELECTION_COLORS: Partial<Record<NoteElementName, string>> = {
  [NoteElement.TAP_APPROACH]: '#ff4444',      // Red
  [NoteElement.HOLD_START]: '#ff4444',
  [NoteElement.HOLD_END]: '#ff4444',
  [NoteElement.TIMELINE_TAP]: '#f59e0b',      // Orange
  [NoteElement.TIMELINE_HOLD_START]: '#f59e0b',
  [NoteElement.TIMELINE_HOLD_END]: '#f59e0b',
  [NoteElement.TIMELINE_HOLD_CONNECTING]: '#f59e0b'
};
