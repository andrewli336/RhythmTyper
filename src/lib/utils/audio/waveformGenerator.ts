// [min, max] pairs per sample bucket, redrawn every frame so it stays sharp at any zoom

interface Waveform {
  // [min, max] per bucket, interleaved
  peaks: Float32Array;
  bucketSize: number;
  sampleRate: number;
}

export const generateWaveform = async (
  audioBuffer: Pick<AudioBuffer, 'numberOfChannels' | 'length' | 'getChannelData' | 'sampleRate'>,
  opts: { bucketSize?: number } = {},
): Promise<Waveform> => {
  const bucketSize = opts.bucketSize || 16;

  const numChannels = audioBuffer.numberOfChannels;
  const totalSamples = audioBuffer.length;

  const mono = new Float32Array(totalSamples);
  for (let ch = 0; ch < numChannels; ch++) {
    const data = audioBuffer.getChannelData(ch);
    for (let i = 0; i < totalSamples; i++) mono[i] += data[i];
  }
  if (numChannels > 1) {
    const inv = 1 / numChannels;
    for (let i = 0; i < totalSamples; i++) mono[i] *= inv;
  }

  const totalBuckets = Math.max(1, Math.ceil(totalSamples / bucketSize));
  const peaks = new Float32Array(totalBuckets * 2);

  for (let b = 0; b < totalBuckets; b++) {
    const start = b * bucketSize;
    const end = Math.min(totalSamples, start + bucketSize);
    let min = 0;
    let max = 0;
    for (let i = start; i < end; i++) {
      const s = mono[i];
      if (s > max) max = s;
      else if (s < min) min = s;
    }
    if (max > 1) max = 1;
    if (min < -1) min = -1;
    peaks[2 * b] = min;
    peaks[2 * b + 1] = max;

    if ((b & 0xfff) === 0xfff) {
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }

  return { peaks, bucketSize, sampleRate: audioBuffer.sampleRate };
};
