// What src/ uses of the vendored node (scheduled-soundtouch-audio-node.js).

export interface ScheduledSoundTouchNode extends AudioWorkletNode {
  readonly playing: boolean;
  // The worklet has the song and can start
  readonly ready: boolean;
  get tempo(): AudioParam | undefined;
  set tempo(value: number);
  get pitch(): AudioParam | undefined;
  set pitch(value: number);
  // Song seconds from `offset`; `duration` defaults to the buffer's
  start(when?: number | null, offset?: number | null, duration?: number | null): void;
  stop(): void;
  // Called by stop() and at the end of the song; the node never sets it itself
  onended?: (() => void) | null;
}

export function createScheduledSoundTouchNode(
  audioCtx: BaseAudioContext,
  audioBuffer: AudioBuffer,
  onInitialized?: ((node: ScheduledSoundTouchNode) => void) | null,
): ScheduledSoundTouchNode;
