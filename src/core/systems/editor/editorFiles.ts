// The open difficulty's song, background and video, which "Own files" lets each difficulty replace
// A difficulty with its own song never uses the mapset's video, because that's timed to another song
import type { EditorDifficulty, EditorFile, EditorMapData, EditorMedia } from './editorDocument';

type MaybeMap = EditorMapData | null | undefined;
type MaybeDiff = EditorDifficulty | null | undefined;

const currentDiff = (mapData: MaybeMap): EditorDifficulty | null =>
  mapData?.difficulties?.[mapData?.currentDifficulty] ?? null;

export const hasOwnFiles = (diff: MaybeDiff): boolean => !!diff?.ownFiles;

// Whether this difficulty plays its own song rather than the mapset's
export const usesOwnAudio = (diff: MaybeDiff): boolean => hasOwnFiles(diff) && !!diff!.audioFile;

export const usesOwnBackground = (diff: MaybeDiff): boolean => hasOwnFiles(diff) && !!diff!.backgroundFile;

// Whether this difficulty's video is its own (which might be none) rather than the mapset's
const usesOwnVideo = (diff: MaybeDiff): boolean => hasOwnFiles(diff) && (!!diff!.videoFile || usesOwnAudio(diff));

// The song a difficulty plays: its own if it has one, otherwise the mapset's
const songOf = (mapData: MaybeMap, diff: MaybeDiff): EditorFile | null =>
  (usesOwnAudio(diff) ? diff!.audioFile : mapData?.metadata?.audioFile) ?? null;

// Only a File (or an entry naming one) has a name
type NamedFile = { name?: string; size?: number } | null;

const sameFile = (a: EditorFile | null, b: EditorFile | null): boolean => {
  const x = a as NamedFile, y = b as NamedFile;
  return a === b || (!!x?.name && x.name === y?.name && x.size === y?.size);
};

// Whether two difficulties play the same song: both the mapset's, the same Blob, or a file
// with the same name and size
export function sameSong(mapData: MaybeMap, a: MaybeDiff, b: MaybeDiff): boolean {
  if (!usesOwnAudio(a) && !usesOwnAudio(b)) return true;
  return sameFile(songOf(mapData, a), songOf(mapData, b));
}

// The first difficulty that plays the mapset's song, or null
export function mapsetSongDifficulty(difficulties: Record<string, EditorDifficulty> | null | undefined): EditorDifficulty | null {
  return Object.values(difficulties ?? {}).find(diff => !usesOwnAudio(diff)) ?? null;
}

// Whether any difficulty other than the open one plays the mapset's song
const othersPlayMapsetSong = (mapData: MaybeMap): boolean =>
  Object.entries(mapData?.difficulties ?? {})
    .some(([key, diff]) => key !== mapData!.currentDifficulty && !usesOwnAudio(diff));

// What a patch is allowed to set, on the difficulty or the mapset
type FilePatch = EditorMedia & Pick<EditorDifficulty, 'ownFiles' | 'timingPoints'>;

function patchTarget(prev: EditorMapData, toDifficulty: boolean, patch: FilePatch): EditorMapData {
  if (toDifficulty) {
    const diff = currentDiff(prev);
    return {
      ...prev,
      difficulties: { ...prev.difficulties, [prev.currentDifficulty]: { ...diff!, ...patch } }
    };
  }
  return { ...prev, metadata: { ...prev.metadata, ...patch } };
}

interface EditorAudio {
  own: boolean;
  audioFile: EditorFile | null;
  duration: number;
  previewTime: number;
}

interface EditorBackground {
  own: boolean;
  file: EditorFile | null;
}

interface EditorVideo {
  own: boolean;
  file: EditorFile | null;
  startTime: number;
}

// The open difficulty's song: `{own, audioFile, duration, previewTime}`
export function editorAudio(mapData: MaybeMap): EditorAudio {
  const diff = currentDiff(mapData);
  const own = usesOwnAudio(diff);
  const source: EditorMedia = own ? diff! : (mapData?.metadata ?? {});
  return {
    own,
    audioFile: source.audioFile ?? null,
    duration: source.duration ?? 0,
    previewTime: source.previewTime ?? -1
  };
}

// A song picked with "Own files" on is the difficulty's own unless no other difficulty plays
// the mapset's, so the mapset never has a song nobody plays
export function withEditorAudio(prev: EditorMapData, patch: EditorMedia): EditorMapData {
  const diff = currentDiff(prev);
  const toDifficulty = usesOwnAudio(diff)
    || (hasOwnFiles(diff) && !!patch.audioFile && othersPlayMapsetSong(prev));
  return patchTarget(prev, toDifficulty, patch);
}

// The open difficulty's background: `{own, file}`
export function editorBackground(mapData: MaybeMap): EditorBackground {
  const diff = currentDiff(mapData);
  const own = usesOwnBackground(diff);
  return { own, file: (own ? diff!.backgroundFile : mapData?.metadata?.backgroundFile) ?? null };
}

// Sets the background: the difficulty's if "Own files" is on, otherwise the mapset's
export function withEditorBackground(prev: EditorMapData, file: EditorFile | null): EditorMapData {
  return patchTarget(prev, hasOwnFiles(currentDiff(prev)), { backgroundFile: file });
}

// The open difficulty's video: `{own, file, startTime}`
export function editorVideo(mapData: MaybeMap): EditorVideo {
  const diff = currentDiff(mapData);
  const own = usesOwnVideo(diff);
  const source: EditorMedia = own ? diff! : (mapData?.metadata ?? {});
  return { own, file: source.videoFile ?? null, startTime: source.videoStartTime ?? 0 };
}

// A video picked with "Own files" on is the difficulty's, and an offset goes on whichever shows
export function withEditorVideo(prev: EditorMapData, patch: Pick<EditorMedia, 'videoFile' | 'videoStartTime'>): EditorMapData {
  const diff = currentDiff(prev);
  const toDifficulty = usesOwnVideo(diff) || (hasOwnFiles(diff) && !!patch.videoFile);
  return patchTarget(prev, toDifficulty, patch);
}

// Only offered with more than one difficulty, since a lone one's files are the mapset's
export function canToggleOwnFiles(mapData: MaybeMap): boolean {
  return Object.keys(mapData?.difficulties ?? {}).length > 1;
}

const NO_OWN_SONG: EditorMedia = { audioFile: null, duration: 0, audioInfo: null, previewTime: -1 };

// Drops the open difficulty's own song, so it goes back to the mapset's song and timing
export function removeOwnAudio(prev: EditorMapData): EditorMapData {
  const diff = currentDiff(prev);
  if (!usesOwnAudio(diff)) return prev;
  const timingPoints = mapsetSongDifficulty(prev.difficulties)?.timingPoints ?? diff!.timingPoints;
  return patchTarget(prev, true, { ...NO_OWN_SONG, timingPoints });
}

// Drops the open difficulty's own background, so it shows the mapset's again
export function removeOwnBackground(prev: EditorMapData): EditorMapData {
  return patchTarget(prev, true, { backgroundFile: null });
}

// Removes the difficulty's own video if it has one, otherwise the mapset's
export function removeEditorVideo(prev: EditorMapData): EditorMapData {
  const diff = currentDiff(prev);
  return patchTarget(prev, hasOwnFiles(diff) && !!diff!.videoFile, { videoFile: null, videoStartTime: 0 });
}

// Whether the video's ✕ does anything: with "Own files" on it only removes the difficulty's own
export function canRemoveVideo(mapData: MaybeMap): boolean {
  const video = editorVideo(mapData);
  return !!video.file && (video.own || !hasOwnFiles(currentDiff(mapData)));
}

// Whether a difficulty has any file of its own that turning "Own files" off would drop
export function hasOwnFilesChosen(diff: MaybeDiff): boolean {
  return hasOwnFiles(diff) && !!(diff!.audioFile || diff!.backgroundFile || diff!.videoFile);
}

// Turning it off drops every file the difficulty owns
export function toggleOwnFiles(prev: EditorMapData): EditorMapData {
  const diff = currentDiff(prev);
  if (!diff) return prev;
  if (!hasOwnFiles(diff)) return patchTarget(prev, true, { ownFiles: true });

  return patchTarget(removeOwnAudio(prev), true, {
    ...NO_OWN_SONG, ownFiles: false, backgroundFile: null, videoFile: null, videoStartTime: 0
  });
}

// After a delete, if no difficulty plays the mapset's song, the first one's own song becomes the mapset's
export function ensureMapsetSong(data: EditorMapData): EditorMapData {
  if (mapsetSongDifficulty(data.difficulties)) return data;
  const [key, diff] = Object.entries(data.difficulties)[0] ?? [];
  if (!diff) return data;
  const { audioFile, duration, audioInfo, previewTime } = diff;
  return {
    ...data,
    metadata: { ...data.metadata, audioFile, duration, audioInfo, previewTime },
    difficulties: { ...data.difficulties, [key!]: { ...diff, ...NO_OWN_SONG } }
  };
}
