import { audioManager } from '../../../managers/audioManager';
import { withEditorAudio, withEditorBackground, withEditorVideo } from '../editorFiles';
import type { EditorAudioState, EditorMapData, SetMapData, StateSetter } from '../editorDocument';

export interface AudioUploadContext {
  setMapData: SetMapData;
  setAudioState: StateSetter<EditorAudioState>;
  // bpm, and the offset in ms
  updateAudioTiming: (bpm: number, offsetMs: number) => void;
  mapData: EditorMapData;
}

const AUDIO_FORMATS = ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/ogg', 'application/ogg', 'audio/vorbis', 'audio/m4a', 'audio/x-m4a', 'audio/aac'];
const AUDIO_EXTENSIONS = /\.(mp3|wav|ogg|m4a|aac)$/i;
const IMAGE_FORMATS = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const VIDEO_FORMATS = ['video/mp4', 'video/webm', 'video/ogg'];
const UNSUPPORTED_VIDEO_FORMATS = ['avi', 'wmv', 'flv', 'mkv', 'mov', 'rm', 'rmvb', '3gp'];

// Accept strings for file pickers (see lib/utils/pickFile)
export const AUDIO_ACCEPT = AUDIO_FORMATS.join(',');
export const IMAGE_ACCEPT = IMAGE_FORMATS.join(',');
export const VIDEO_ACCEPT = 'video/mp4,video/webm,video/ogg,.mp4,.webm,.ogg,.ogv';

export async function handleAudioUpload(file: File, { setMapData, setAudioState, updateAudioTiming, mapData }: AudioUploadContext): Promise<void> {
  // Checks the MIME type first, then the extension
  if (!AUDIO_FORMATS.includes(file.type) && !file.name.match(AUDIO_EXTENSIONS)) {
    throw new Error('Unsupported audio format. Please use MP3, WAV, OGG, or M4A files.');
  }

  const audioInfo = await audioManager.loadAudioFile(file);

  // The open difficulty's song: the mapset's, unless that difficulty has its own
  setMapData(prev => withEditorAudio(prev, {
    audioFile: file,
    duration: audioInfo.duration,
    audioInfo: {
      sampleRate: audioInfo.sampleRate,
      channels: audioInfo.channels
    }
  }));

  setAudioState(prev => ({
    ...prev,
    duration: audioInfo.duration,
    currentTime: 0,
    progress: 0,
    metronomeEnabled: false,
    metronomeVolume: 0.9,
    downbeatEnabled: true,
    playbackRate: audioManager.getPlaybackRate(),
  }));

  const firstPoint = mapData.difficulties[mapData.currentDifficulty]?.timingPoints?.[0];
  if (firstPoint) {
    updateAudioTiming(firstPoint.bpm, (firstPoint.time || 0) * 1000);
  }

  // No time-update callback here: useEditorAudio's own, which only sets React state on
  // significant changes, is already in place
}

export async function handleBackgroundImageUpload(file: File, { setMapData }: { setMapData: SetMapData }): Promise<void> {
  if (!IMAGE_FORMATS.includes(file.type)) {
    throw new Error('Please select a valid image file (JPG, PNG, WebP)');
  }

  // The open difficulty's background: the mapset's, unless it has Own files on
  setMapData(prev => withEditorBackground(prev, file));
}

export async function handleVideoUpload(file: File, { setMapData }: { setMapData: SetMapData }): Promise<void> {
  const extension = file.name.toLowerCase().split('.').pop()!;

  if (UNSUPPORTED_VIDEO_FORMATS.includes(extension)) {
    throw new Error(`Video format .${extension} is not supported by browsers.\n\nSupported formats: MP4, WebM, OGG\n\nPlease convert your video to MP4 for best compatibility.`);
  }

  if (!VIDEO_FORMATS.includes(file.type) && !file.name.match(/\.(mp4|webm|ogg|ogv)$/i)) {
    throw new Error('Please select a valid video file (MP4, WebM, or OGG)');
  }

  // The open difficulty's video: the mapset's unless it has Own files on
  setMapData(prev => withEditorVideo(prev, { videoFile: file }));
}

