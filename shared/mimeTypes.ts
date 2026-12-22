// A media file's MIME type by its extension, for the Blobs and Files that both
// the client and the upload make from an archive's entries

const MIME_TYPES: Record<string, string> = {
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', bmp: 'image/bmp', webp: 'image/webp',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', avi: 'video/x-msvideo',
  mkv: 'video/x-matroska', flv: 'video/x-flv'
};

function getMimeType(filename: string): string {
  const ext = filename.toLowerCase().split('.').pop() ?? '';
  return MIME_TYPES[ext] || 'application/octet-stream';
}

export { getMimeType };
