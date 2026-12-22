// Makes a decoded MP3 start on the same sample in every browser, because maps are timed to Chrome
// Chrome trims the encoder delay plus 529 samples, but Firefox skips that without a trusted LAME tag
// So we read the tag ourselves and cut or pad the buffer to Chrome's length

const DECODER_DELAY = 529;

// What the first frame header of a stream tells us
interface FrameHeader {
  sampleRate: number;
  samplesPerFrame: number;
  length: number;
  sideInfoSize: number;
}

// lameTag false means no trusted LAME extension, so delay and padding are unknown
interface Mp3GaplessInfo {
  sampleRate: number;
  samplesPerFrame: number;
  frames: number;
  lameTag: boolean;
  encoderDelay: number;
  encoderPadding: number;
}

// Layer III bitrates in kbps, for MPEG-1 and for MPEG-2 & 2.5
const BITRATES = {
  v1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  v2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const SAMPLE_RATES: Record<number, readonly number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

// Only these encoders' delay and padding are trusted, the same rule ffmpeg and Chrome use
const TRUSTED_ENCODERS: readonly string[] = ['LAME', 'Lavf', 'Lavc'];

function parseFrameHeader(bytes: Uint8Array, i: number): FrameHeader | null {
  if (i + 4 > bytes.length) return null;
  if (bytes[i] !== 0xff || (bytes[i + 1] & 0xe0) !== 0xe0) return null;
  const version = (bytes[i + 1] >> 3) & 3;
  const layer = (bytes[i + 1] >> 1) & 3;
  const bitrateIndex = bytes[i + 2] >> 4;
  const rateIndex = (bytes[i + 2] >> 2) & 3;
  if (version === 1 || layer !== 1 || bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) return null;

  const mpeg1 = version === 3;
  const sampleRate = SAMPLE_RATES[version][rateIndex];
  const bitrate = (mpeg1 ? BITRATES.v1 : BITRATES.v2)[bitrateIndex] * 1000;
  const padding = (bytes[i + 2] >> 1) & 1;
  const mono = (bytes[i + 3] >> 6) === 3;
  return {
    sampleRate,
    samplesPerFrame: mpeg1 ? 1152 : 576,
    length: Math.floor((mpeg1 ? 144 : 72) * bitrate / sampleRate) + padding,
    sideInfoSize: mpeg1 ? (mono ? 17 : 32) : (mono ? 9 : 17),
  };
}

function id3v2Size(bytes: Uint8Array): number {
  if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return 0;
  const size = (bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9];
  return 10 + size + (bytes[5] & 0x10 ? 10 : 0);
}

const readU32 = (bytes: Uint8Array, i: number): number => ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
const readAscii = (bytes: Uint8Array, i: number, n: number): string => String.fromCharCode(...bytes.subarray(i, i + n));

// For when the Info frame doesn't say how many frames there are
function countFrames(bytes: Uint8Array, start: number): number {
  let count = 0;
  let i = start;
  let header: FrameHeader | null;
  while ((header = parseFrameHeader(bytes, i))) {
    count++;
    i += header.length;
  }
  return count;
}

// `data` is the whole file, read before decodeAudioData empties it
// Returns null when the file has no Info or Xing frame
export function readMp3GaplessInfo(data: ArrayBuffer | Uint8Array): Mp3GaplessInfo | null {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);

  // The first frame follows the ID3v2 tag, allowing a bit of junk after it
  let start = id3v2Size(bytes);
  const searchEnd = Math.min(bytes.length, start + 4096);
  let header: FrameHeader | null = null;
  for (; start < searchEnd; start++) {
    header = parseFrameHeader(bytes, start);
    if (header) break;
  }
  if (!header) return null;

  const xing = start + 4 + header.sideInfoSize;
  const tagName = readAscii(bytes, xing, 4);
  if (tagName !== 'Xing' && tagName !== 'Info') return null;

  const flags = readU32(bytes, xing + 4);
  let pos = xing + 8;
  let frames: number | null = null;
  if (flags & 1) { frames = readU32(bytes, pos); pos += 4; }
  if (flags & 2) pos += 4;   // Byte count
  if (flags & 4) pos += 100; // Seek TOC
  if (flags & 8) pos += 4;   // Quality

  // The LAME extension starts with a 9-byte encoder name, and holds delay and padding as two
  // 12-bit numbers 21 bytes in
  // It may not fit at all, since the fields above already fill a 48kbps Xing frame
  const lameTag = pos + 24 <= start + header.length && TRUSTED_ENCODERS.includes(readAscii(bytes, pos, 4));
  const encoderDelay = lameTag ? (bytes[pos + 21] << 4) | (bytes[pos + 22] >> 4) : 0;
  const encoderPadding = lameTag ? ((bytes[pos + 22] & 0x0f) << 8) | bytes[pos + 23] : 0;

  if (!frames) frames = countFrames(bytes, start + header.length);
  if (!frames) return null;

  return { sampleRate: header.sampleRate, samplesPerFrame: header.samplesPerFrame, frames, lameTag, encoderDelay, encoderPadding };
}

// How many samples Chrome and ffmpeg cut from the front
// It's the delay plus 529 with a trusted LAME extension, otherwise 0
const canonicalLead = (info: Mp3GaplessInfo): number => (info.lameTag ? info.encoderDelay + DECODER_DELAY : 0);

// The decoded length Chrome and ffmpeg give, in samples at the file's own rate
// The trimmed end can't go past the real end, so padding under 529 trims nothing
function canonicalLength(info: Mp3GaplessInfo): number {
  const raw = info.frames * info.samplesPerFrame;
  const end = info.lameTag ? Math.min(raw, raw - info.encoderPadding + DECODER_DELAY) : raw;
  return end - canonicalLead(info);
}

// Firefox's length, where only the decoder delay gets trimmed
function decoderDelayOnlyLength(info: Mp3GaplessInfo): number {
  return info.frames * info.samplesPerFrame - DECODER_DELAY;
}

// Where the real audio sits in the decoded buffer, or null to leave the buffer as it is
// A negative start means silence gets added at the front
export function gaplessCorrection(info: Mp3GaplessInfo | null, decodedLength: number, decodedRate: number): { start: number; length: number } | null {
  if (!info) return null;
  const ratio = decodedRate / info.sampleRate;
  // When decodeAudioData resamples, it can round the length off by a sample or two
  const matches = (sourceLength: number): boolean => Math.abs(decodedLength - sourceLength * ratio) <= 2 + ratio;

  const canonical = canonicalLength(info);
  if (matches(canonical)) return null;
  if (!matches(decoderDelayOnlyLength(info))) return null;

  const start = Math.round((canonicalLead(info) - DECODER_DELAY) * ratio);
  const length = Math.min(Math.round(canonical * ratio), decodedLength - start);
  return length > 0 ? { start, length } : null;
}
