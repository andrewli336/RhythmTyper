// Audio helpers that the editor and gameplay both use

import { readMp3GaplessInfo, gaplessCorrection } from './mp3Gapless';

// The only place the editor and gameplay decode audio, so the waveform, the sound and the
// note clock all use the same samples
// Decoding empties arrayBuffer, so pass a copy if you still need it afterwards
export async function decodeSongAudio(audioContext: BaseAudioContext, arrayBuffer: ArrayBuffer): Promise<AudioBuffer> {
  const gapless = readMp3GaplessInfo(arrayBuffer);
  let buffer = await audioContext.decodeAudioData(arrayBuffer);

  const cut = gaplessCorrection(gapless, buffer.length, buffer.sampleRate);
  if (cut) {
    // A negative start puts that much silence at the front
    const from = Math.max(0, cut.start);
    const to = Math.max(0, -cut.start);
    const count = Math.min(cut.length - to, buffer.length - from);
    const corrected = audioContext.createBuffer(buffer.numberOfChannels, cut.length, buffer.sampleRate);
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      corrected.copyToChannel(buffer.getChannelData(ch).subarray(from, from + count), ch, to);
    }
    buffer = corrected;
  }

  if (buffer.sampleRate !== audioContext.sampleRate) {
    buffer = await resampleBuffer(buffer, audioContext.sampleRate);
  }
  return buffer;
}

// Safari on macOS doesn't resample decoded audio to the AudioContext's rate by itself
async function resampleBuffer(buffer: AudioBuffer, targetSampleRate: number): Promise<AudioBuffer> {
  const numChannels = buffer.numberOfChannels;
  const duration = buffer.duration;
  const targetLength = Math.ceil(duration * targetSampleRate);

  const offlineCtx = new OfflineAudioContext(numChannels, targetLength, targetSampleRate);
  const source = offlineCtx.createBufferSource();
  source.buffer = buffer;
  source.connect(offlineCtx.destination);
  source.start(0);

  return await offlineCtx.startRendering();
}

// The song's length in seconds from the metadata, without decoding, or 0 if unreadable
export function readAudioDuration(file: Blob): Promise<number> {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const done = (seconds: number) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(seconds) ? seconds : 0);
    };
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => done(audio.duration);
    audio.onerror = () => done(0);
    audio.src = url;
  });
}
