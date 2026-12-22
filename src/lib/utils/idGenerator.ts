import { randomId } from '../../../shared/ids';

export { generateMapsetId } from '../../../shared/ids';

export const generateDifficultyId = (): string => randomId(4);

// An id for editor objects that's only ever compared, never parsed
export const generateUniqueId = (): string => {
  return `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
};

export const sanitizeFilename = (str: string, { replacement = '', maxLength = 100 }: { replacement?: string; maxLength?: number } = {}): string => {
  return str
    .replace(/[<>:"/\\|?*]/g, replacement)
    .trim()
    .substring(0, maxLength);
};

export const generateDifficultyFilename = (songName: string, diffName: string): string => {
  const sanitizedSongName = sanitizeFilename(songName);
  const sanitizedDiffName = sanitizeFilename(diffName);
  return `${sanitizedSongName}-${sanitizedDiffName}.rtm.json`;
};

export const generateRTMFilename = (songName: string): string => {
  const sanitizedSongName = sanitizeFilename(songName);
  return `${sanitizedSongName}.rtm`;
};

export const generateRTMFilenameWithId = (mapsetId: string, songName: string): string => {
  const sanitizedSongName = sanitizeFilename(songName);
  return `${mapsetId}-${sanitizedSongName}.rtm`;
};