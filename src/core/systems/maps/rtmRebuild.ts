// Rebuilds a .rtm from stored rows exactly as they were
// Deliberately not exportUtils.createRTMFile, which builds from the live editor state

import {
  getMapMeta, getMapAudio, getMapImages, getMapVideo, getMapHitsounds, getMapDifficulties
} from './mapDB';
import { isPointNote } from '../../../../shared/noteKinds';
import type JSZip from 'jszip';
import type { DifficultyData, DifficultyMeta } from './mapParts';
import type { RtmFileNote, RtmFileTypingSection } from './rtmValidation';

// The server's re-zip level, so a rebuilt file is about the downloaded one's size
const COMPRESSION = { compression: 'DEFLATE', compressionOptions: { level: 6 } } as const;

// Notes are stored in seconds and written back in ms, as every .rtm on disk has them
type StoredNote = DifficultyData['notes'][number] & { time?: number };

export function toArchiveTimes(json: DifficultyData): Omit<DifficultyData, 'notes' | 'typingSections' | 'bursts'> & { notes: RtmFileNote[]; typingSections: RtmFileTypingSection[] } {
  const scale = <T>(value: T): T | number => (typeof value === 'number' ? Math.round(value * 1000) : value);
  // The parser lifts bursts out of the notes, so they go back in or the editor would lose them
  const { bursts, ...rest } = json;
  return {
    ...rest,
    // A point note's start is `time` in the file but `startTime` in memory
    // Old rows have both, and `startTime` is the one edits kept current
    notes: [...(json.notes as StoredNote[] || []), ...(bursts as StoredNote[] || [])].map(({ time, startTime, ...note }): RtmFileNote => {
      const start = scale(startTime ?? time);
      return {
        ...note,
        ...(start === undefined ? {} : isPointNote(note) ? { time: start } : { startTime: start }),
        ...(note.endTime !== undefined ? { endTime: scale(note.endTime) } : {})
      } as RtmFileNote;
    }),
    typingSections: (json.typingSections || []).map((section): RtmFileTypingSection => ({
      ...section,
      ...(section.startTime !== undefined ? { startTime: scale(section.startTime) } : {}),
      ...(section.endTime !== undefined ? { endTime: scale(section.endTime) } : {})
    }))
  };
}

// The .rtm as an open in-memory archive for rtmParser, or null if the map isn't stored
// It's left uncompressed because compressing first took seconds on big maps
export async function buildRtmArchive(key: string, { indent = 2 }: { indent?: number } = {}): Promise<JSZip | null> {
  const meta = await getMapMeta(key);
  if (!meta) return null;

  const [audio, images, video, hitsounds, difficulties] = await Promise.all([
    getMapAudio(key),
    getMapImages(key),
    getMapVideo(key),
    getMapHitsounds(key),
    getMapDifficulties(key)
  ]);

  const { default: JSZip } = await import('jszip');

  const zip = new JSZip();

  // meta.json exactly as it was, so fields the in-memory object drops make it through the round trip
  zip.file('meta.json', JSON.stringify(meta.rawMeta ?? {}, null, indent));

  if (audio?.blob) zip.file(audio.filename, audio.blob);
  for (const own of audio?.extra || []) {
    zip.file(own.filename, own.blob);
  }
  for (const bg of images?.backgrounds || []) {
    zip.file(bg.filename, bg.blob);
  }
  if (video?.blob) zip.file(video.filename!, video.blob);
  for (const own of video?.extra || []) {
    zip.file(own.filename, own.blob);
  }
  for (const sound of hitsounds?.files || []) {
    zip.file(`hitsounds/${sound.filename}`, sound.blob);
  }

  // Keep meta.json's filenames and the server's star ratings, which re-exporting would throw away
  const ratingsById = new Map((meta.difficulties || []).map(d => [d.diffId, d]));
  for (const { diffId, json } of difficulties) {
    const display: Partial<DifficultyMeta> = ratingsById.get(diffId) || {};
    const filename = display.filename || `${diffId}.rtm.json`;
    const body = {
      mapsetId: meta.rawMeta?.mapsetId ?? meta.mapsetId,
      diffId,
      name: display.name,
      overallDifficulty: display.overallDifficulty,
      overallDifficultyNC: display.overallDifficultyNC,
      overallDifficultyHT: display.overallDifficultyHT,
      starRating: display.starRating,
      starRatingNC: display.starRatingNC,
      starRatingHT: display.starRatingHT,
      starRatingVersion: display.starRatingVersion,
      isServerCalculated: display.isServerCalculated,
      ...(display.audioFile ? { audioFile: display.audioFile, previewTime: display.previewTime } : {}),
      ...(display.bgFile ? { bgFile: display.bgFile } : {}),
      ...(display.videoFile ? { videoFile: display.videoFile, videoStartTime: display.videoStartTime } : {}),
      ...toArchiveTimes(json)
    };
    zip.file(filename, JSON.stringify(body, null, indent));
  }

  return zip;
}

// The .rtm file for saving to disk, or null if the map isn't stored
export async function rebuildRtm(key: string): Promise<Blob | null> {
  const zip = await buildRtmArchive(key);
  return zip ? zip.generateAsync({ type: 'blob', ...COMPRESSION }) : null;
}
