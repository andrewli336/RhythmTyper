import {
  getHitsoundBasename, hitsoundIndexOf, HOLD_LOOP_SOUNDS
} from '../../constants/hitsoundConstants';
import settingsManager from "../managers/settingsManager";
import { loadDefaultHitsounds, loadHoldLoopSounds } from './hitsounds/defaultHitsoundLoader';
import { loadCustomHitsounds } from './hitsounds/customHitsoundLoader';
import { exportHitsoundsZip, exportDefaultHitsoundsZip } from './hitsounds/hitsoundExport';
import { preloadMapHitsounds } from './hitsounds/preloadHitsounds';
import type { HitsoundZipSource } from './hitsounds/customHitsoundLoader';
import type { MapNote, HitsoundPart, NoteHitsound } from '../../types/notes';

// Decoded sounds by basename ('soft-hitclap', 'normal-hitnormal47'), or hold
// loops by loop type ('normal', 'soft', 'drum')
type SoundBuffers = Map<string, AudioBuffer>;

// A sound the way it came in the pack, kept for exporting
interface OriginalHitsoundFile {
  extension: string;
  data: ArrayBuffer;
}

interface HitsoundPlayOptions {
  masterVolumeOnly?: boolean;
  // The note's custom sample number (0 means the plain file)
  index?: number;
}

// A hold loop that's playing, for holdLoopManager
export interface HoldLoopSound {
  source: AudioBufferSourceNode;
  gainNode: GainNode;
}

class HitsoundManager {
  defaultHitsounds: SoundBuffers;
  customHitsounds: SoundBuffers;
  customHitsoundFiles: Map<string, OriginalHitsoundFile>;
  holdLoopSounds: SoundBuffers;
  defaultHoldLoops: SoundBuffers;
  activeHitsounds: SoundBuffers;
  activeHoldLoops: SoundBuffers;
  globalVolume: number;
  audioContext: AudioContext | null;
  initialized: boolean;
  // Set while preloadMapHitsounds is loading the hold loops
  declare _preloadingLoops?: boolean;

  constructor() {
    this.defaultHitsounds = new Map();
    this.customHitsounds = new Map();
    // The original files, so exporting doesn't re-encode to WAV (4 MB .ogg vs ~30 MB WAV)
    this.customHitsoundFiles = new Map();
    this.holdLoopSounds = new Map();
    this.defaultHoldLoops = new Map();

    this.activeHitsounds = this.defaultHitsounds;
    this.activeHoldLoops = this.defaultHoldLoops;

    this.globalVolume = 100;

    this.audioContext = null;
    this.initialized = false;
  }

  async initialize(audioContext: AudioContext) {
    if (this.initialized && this.audioContext === audioContext) return;

    this.audioContext = audioContext;

    this.defaultHitsounds.clear();
    this.customHitsounds.clear();
    this.holdLoopSounds.clear();

    await loadDefaultHitsounds(this);

    try {
      await this.loadHoldLoopSounds();
    } catch {
      // The hold loop sounds aren't available, so carry on without them
    }

    this.initialized = true;
  }

  loadHoldLoopSounds() {
    return loadHoldLoopSounds(this);
  }

  loadCustomHitsounds(zipFile: HitsoundZipSource) {
    return loadCustomHitsounds(this, zipFile);
  }

  // `index` is the note's custom number, falling back to the plain sound like osu! does
  getHitsound(sampleSet: string, hitsoundType: string, index: unknown = 0): AudioBuffer | undefined {
    const basename = getHitsoundBasename(sampleSet, hitsoundType);

    if (!settingsManager.get('audio.enableMapHitsounds')) {
      return this.defaultHitsounds.get(basename);
    }

    if (hitsoundIndexOf(index)) {
      const numbered = this.activeHitsounds.get(getHitsoundBasename(sampleSet, hitsoundType, index));
      if (numbered) return numbered;
    }

    return this.activeHitsounds.get(basename);
  }

  getHoldLoopSound(loopType: string): AudioBuffer | undefined {
    const loops = settingsManager.get('audio.enableMapHitsounds') ? this.activeHoldLoops : this.defaultHoldLoops;
    return loops.get(loopType);
  }

  setGlobalVolume(volume: number) {
    this.globalVolume = Math.max(0, Math.min(100, volume));
  }

  updateVolume() {
    this.globalVolume = settingsManager.getEffectiveHitsoundVolume();
  }

  // masterVolumeOnly: editor playback skips the hitsound volume setting but not master
  playHitsound(sampleSet: string, hitsoundType: string, volume = 100, time = 0,
    { masterVolumeOnly = false, index = 0 }: HitsoundPlayOptions = {}): AudioBufferSourceNode | null {
    // For master-only callers, only master can mute them, through the gain below
    if (!this.audioContext || (this.globalVolume === 0 && !masterVolumeOnly)) return null;

    const audioBuffer = this.getHitsound(sampleSet, hitsoundType, index);
    if (!audioBuffer) return null;

    try {
      const source = this.audioContext.createBufferSource();
      const gainNode = this.audioContext.createGain();

      source.buffer = audioBuffer;
      source.connect(gainNode);
      gainNode.connect(this.audioContext.destination);

      gainNode.gain.value = this._gainFor(volume, masterVolumeOnly);
      source.start(time);

      return source;
    } catch (error) {
      console.error(error);
      return null;
    }
  }

  _gainFor(volume: number, masterVolumeOnly: boolean): number {
    const globalFactor = masterVolumeOnly
      ? settingsManager.get('audio', 'masterVolume') / 100
      : this.globalVolume / 100;
    return globalFactor * (volume / 100);
  }

  playTapNote(hitsoundData: NoteHitsound | null | undefined, time = 0, options: HitsoundPlayOptions = {}): AudioBufferSourceNode[] {
    if (!hitsoundData?.sounds) return [];
    const { sampleSet, volume, sounds } = hitsoundData;
    if (!sampleSet || typeof volume !== 'number') return [];
    return this._playSounds(sampleSet, sounds, volume, time, { ...options, index: hitsoundData.index });
  }

  _playSounds(sampleSet: string | undefined, sounds: Record<string, boolean> | undefined, volume: number | undefined,
    time: number, playOptions: HitsoundPlayOptions): AudioBufferSourceNode[] {
    const sources: AudioBufferSourceNode[] = [];
    for (const [hitsoundType, enabled] of Object.entries(sounds!)) {
      if (!enabled) continue;
      const source = this.playHitsound(sampleSet!, hitsoundType, volume, time, playOptions);
      if (source) sources.push(source);
    }
    return sources;
  }

  // A hold's start or end sounds (hitsoundData.start or .end)
  _playHoldEdge(hitsoundData: NoteHitsound | null | undefined, edge: HitsoundPart | undefined, time: number,
    options: HitsoundPlayOptions): AudioBufferSourceNode[] {
    if (!edge) return [];
    return this._playSounds(hitsoundData!.sampleSet, edge.sounds, edge.volume, time,
      { ...options, index: edge.index ?? hitsoundData!.index });
  }

  playHoldNoteStart(hitsoundData: NoteHitsound | null | undefined, time = 0, options: HitsoundPlayOptions = {}): AudioBufferSourceNode[] {
    return this._playHoldEdge(hitsoundData, hitsoundData?.start, time, options);
  }

  playHoldNoteEnd(hitsoundData: NoteHitsound | null | undefined, time = 0, options: HitsoundPlayOptions = {}): AudioBufferSourceNode[] {
    return this._playHoldEdge(hitsoundData, hitsoundData?.end, time, options);
  }

  playHoldNoteLoop(hitsoundData: NoteHitsound | null | undefined, startTime: number, endTime: number | null = null,
    { masterVolumeOnly = false }: Pick<HitsoundPlayOptions, 'masterVolumeOnly'> = {}): HoldLoopSound | null {
    const hold = hitsoundData?.hold;
    if (!hold || typeof hold.volume !== 'number' || hold.loop === HOLD_LOOP_SOUNDS.SILENT) return null;

    const audioBuffer = this.getHoldLoopSound(hold.loop!);
    if (!audioBuffer || !this.audioContext) return null;

    const source = this.audioContext.createBufferSource();
    const gainNode = this.audioContext.createGain();

    source.buffer = audioBuffer;
    source.loop = true;
    source.connect(gainNode);
    gainNode.connect(this.audioContext.destination);

    gainNode.gain.value = this._gainFor(hold.volume, masterVolumeOnly);

    try {
      source.start(startTime);
    } catch (error) {
      console.error(error);
      return null;
    }

    if (endTime !== null) {
      source.stop(endTime);
    }

    return { source, gainNode };
  }

  exportHitsoundsZip() {
    return exportHitsoundsZip(this);
  }

  exportDefaultHitsoundsZip() {
    return exportDefaultHitsoundsZip(this);
  }

  clearCustomHitsounds() {
    this.customHitsounds.clear();
    this.customHitsoundFiles.clear();
    this.holdLoopSounds.clear();

    this.activeHitsounds = this.defaultHitsounds;
    this.activeHoldLoops = this.defaultHoldLoops;
  }

  // 0.1s of silence
  createSilentBuffer(): AudioBuffer {
    const { sampleRate } = this.audioContext!;
    return this.audioContext!.createBuffer(2, sampleRate * 0.1, sampleRate);
  }

  updateActiveSounds() {
    this.activeHitsounds = this.customHitsounds.size > 0
      ? new Map([...this.defaultHitsounds, ...this.customHitsounds])
      : this.defaultHitsounds;
    this.activeHoldLoops = this.holdLoopSounds.size > 0
      ? new Map([...this.defaultHoldLoops, ...this.holdLoopSounds])
      : this.defaultHoldLoops;
  }

  hasCustomHitsounds() {
    return this.customHitsounds.size > 0;
  }

  exportCustomHitsoundsMap(): Map<string, ArrayBuffer> | null {
    if (!this.hasCustomHitsounds()) {
      return null;
    }

    const hitsoundsMap = new Map<string, ArrayBuffer>();

    // Copies, because the receiver decodes them and decoding detaches the buffer
    this.customHitsoundFiles.forEach(({ extension, data }, basename) => {
      hitsoundsMap.set(`${basename}${extension}`, data.slice(0));
    });

    return hitsoundsMap;
  }

  preloadMapHitsounds(notes: readonly MapNote[] | null | undefined) {
    return preloadMapHitsounds(this, notes);
  }
}

export type { HitsoundManager };
const hitsoundManager = new HitsoundManager();
export default hitsoundManager;
