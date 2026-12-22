// The editor's map document, with times in seconds, and the values its hooks pass around
// It's never changed in place: each edit reuses what it didn't touch, because editorHistory.ts
// keeps old versions by reference
import type { Burst } from '../../../../shared/bursts';
import type { Bookmark, MapNote, MapTypingSection, Layer, TimingPoint } from '../../../types/notes';
import type { BeatInfo } from '../timing/timingSystem';

// A file the editor is holding: the File or Blob, or an entry wrapping it
export type EditorFile = File | Blob | { file: File | Blob; name?: string };

// What the audio manager read from a song when it loaded
interface EditorAudioInfo {
  sampleRate?: number;
  channels?: number;
  duration?: number;
}

// Kept in a difficulty's `bursts`, separate from its notes (notes/burstEditing.ts)
export type EditorBurst = Burst<MapNote>;

// The difficulty flags set by the Setup tab's "Custom" options (setup/customOptions.ts)
export interface CustomFlags {
  customKeysEnabled?: boolean;
  numberRowEnabled?: boolean;
  spacebarEnabled?: boolean;
  catchNotesEnabled?: boolean;
  blockNotesEnabled?: boolean;
  mineNotesEnabled?: boolean;
  burstNotesEnabled?: boolean;
}

// The song, background and video a difficulty or the mapset has (editorFiles.ts)
export interface EditorMedia {
  audioFile?: EditorFile | null;
  backgroundFile?: EditorFile | null;
  videoFile?: EditorFile | null;
  videoStartTime?: number;
  duration?: number;
  // In ms; -1 means it isn't set
  previewTime?: number;
  audioInfo?: EditorAudioInfo | null;
}

export interface EditorMetadata extends EditorMedia {
  title?: string;
  artist?: string;
  creator?: string;
  description?: string;
  tags?: string;
  language?: string;
  explicit?: boolean;
  // In edit mode: what changed, sent along with the upload
  patchNotes?: string;
}

// The media fields only belong to it when `ownFiles` is on (editorFiles.ts)
export interface EditorDifficulty extends CustomFlags, EditorMedia {
  id?: string;
  name: string;
  overallDifficulty?: number;
  timingPoints?: TimingPoint[];
  // Taps, holds, catches and mines, but not bursts
  composedNotes?: MapNote[];
  typingSections?: MapTypingSection[];
  bursts?: EditorBurst[];
  layersEnabled?: boolean;
  // In order; index 0 is the default layer
  layers?: Layer[];
  bookmarks?: Bookmark[];
  ownFiles?: boolean;
}

export interface EditorMapData {
  mapsetId?: string | null;
  metadata: EditorMetadata;
  // Keyed by the editor's difficulty id
  difficulties: Record<string, EditorDifficulty>;
  currentDifficulty: string;
  // Only on the copy made for an upload (export/mapUploadHelpers.ts prepareUploadData)
  timingPoints?: TimingPoint[];
}

// `prev` with its open difficulty changed, or `prev` itself when nothing changed
export function updateOpenDifficulty(
  prev: EditorMapData, change: (difficulty: EditorDifficulty) => EditorDifficulty | null | undefined
): EditorMapData {
  const difficulty = prev.difficulties?.[prev.currentDifficulty];
  const next = difficulty && change(difficulty);
  return !next || next === difficulty ? prev : { ...prev, difficulties: { ...prev.difficulties, [prev.currentDifficulty]: next } };
}

// The fields of a difficulty that hold timed objects with ids
export type DifficultyObjectField = 'composedNotes' | 'typingSections' | 'bursts';

// A React state setter, the way useState returns it
export type StateSetter<T> = (value: T | ((prev: T) => T)) => void;

// The id of a note, burst or typing section, the way the selection stores it
export type ObjectId = MapNote['id'];

// Notes and bursts share one selection, and typing sections have their own
export type Selection = Set<ObjectId>;
export type SetSelection = StateSetter<Selection>;

// A copy of `selection` with `id` added, or removed if it was already there
export function toggleId(selection: ReadonlySet<ObjectId>, id: ObjectId): Selection {
  const next = new Set(selection);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

// The map setter from useUndoRedo
// A truthy `skipHistory` isn't undoable and clears the history, and 'merge' folds the change into
// the last edit
export type SetMapData = (
  update: EditorMapData | ((prev: EditorMapData) => EditorMapData),
  skipHistory?: boolean | 'merge'
) => void;

// What the canvas handlers read from a mouse event, DOM or React
export type EditorMouseEvent = Partial<Pick<MouseEvent, 'button' | 'shiftKey' | 'ctrlKey' | 'metaKey'>>;

// The song's playback state (useEditorAudio)
export interface EditorAudioState {
  isPlaying: boolean;
  isPaused: boolean;
  currentTime: number;
  duration: number;
  progress: number;
  metronomeEnabled: boolean;
  metronomeVolume: number;
  downbeatEnabled: boolean;
  playbackRate: number;
  preservePitch: boolean;
  beatInfo: BeatInfo | null;
  inputHitsoundsEnabled: boolean;
  playbackHitsoundsEnabled: boolean;
  backgroundOpacity: number;
  editorHitsoundVolume: number;
  editorMusicVolume: number;
}
