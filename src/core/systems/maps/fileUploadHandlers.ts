import { rtmParser } from './rtmParser';
import { parseOszFile } from './oszParser';
import { normalizePreviewTime } from './timingUtils';
import { audioManager } from '../../managers/audioManager';
import { readAudioDuration } from '../audio/audioUtils';
import { KEYBOARD_LAYOUTS, getLayout } from '../keyboard/keyboardLayouts';
import settingsManager from "../../managers/settingsManager";
import { createDefaultLayers } from '../editor/compose/layerHelpers';
import { editorFeatureFlags } from '../editor/setup/customOptions';
import type JSZip from 'jszip';
import type { MapNote, TimingPoint } from '../../../types/notes';
import type { EditorMapData, SetMapData } from '../editor/editorDocument';
import type { RtmBytes } from './rtmArchive';
import type { HitsoundBuffers } from './rtmAssets';

// The setter for the editor's audio state
type SetEditorAudioState<A> = (update: (prev: A) => A) => void;

// In older files a note might give its key as a column, and a hold its length as a duration
type ImportedNote = MapNote & { column?: number; duration?: number };

// A timing point the way the editor keeps it: always with an id and a time signature
type EditorTimingPoint = TimingPoint & { id: string | number; timeSignature: [number, number] };

// osu! maps are timed about 25ms early, so shifting the timing points moves snapped notes onto the audio
const OSZ_IMPORT_TIMING_OFFSET_SEC = 0.025;

// `fileOrArrayBuffer` can also be an already open archive (a stored map)
export async function handleRtmUpload<A extends object>(fileOrArrayBuffer: RtmBytes | JSZip, { setMapData, setAudioState, user, overrideMapsetId = null, initialDifficulty = null }: {
  setMapData: SetMapData;
  setAudioState: SetEditorAudioState<A>;
  user?: { profile?: { username?: string } | null } | null;
  overrideMapsetId?: string | null;
  // The difficulty to open on: by .rtm diffId, or else by name
  initialDifficulty?: { diffId?: string; name?: string } | null;
}): Promise<void> {
  try {
    const rtmData = await rtmParser.parseRtmFile(fileOrArrayBuffer);
    const audioInfo = await audioManager.loadAudioFile(rtmData.audioFile);

    // A difficulty with its own song has its own timing points, formatted the same way
    const formatTimingPoints = ({ timingPoints, bpm, offset }: { timingPoints?: TimingPoint[] | null; bpm?: number; offset?: number }): EditorTimingPoint[] => {
      const primaryBPM = bpm || 120;
      if (Array.isArray(timingPoints) && timingPoints.length > 0) {
        // rtmParser already normalised these (old offsets recovered into `time`)
        return timingPoints.map(tp => ({
          id: tp.id || Date.now() + Math.random(),
          time: tp.time,
          bpm: tp.bpm || primaryBPM,
          timeSignature: tp.timeSignature || [4, 4]
        }));
      }
      return [{
        id: Date.now(),
        time: (offset || 0) / 1000,
        bpm: primaryBPM,
        timeSignature: [4, 4]
      }];
    };
    const formattedTimingPoints = formatTimingPoints(rtmData);

    // How long the difficulties' own songs are (the mapset's comes from loading it above)
    const ownAudioDurations = new Map<Blob, number>();
    for (const diff of rtmData.difficulties) {
      if (diff.audioData && !ownAudioDurations.has(diff.audioData)) {
        ownAudioDurations.set(diff.audioData, await readAudioDuration(diff.audioData));
      }
    }

    // A difficulty's own background: its bgFile, when it isn't the mapset's (the first one listed)
    const [mapsetBackground, ...otherBackgrounds] = rtmData.backgroundFiles || [];
    const ownBackground = (diff: { bgFile?: string | null }) =>
      diff.bgFile && diff.bgFile !== mapsetBackground?.filename
        ? otherBackgrounds.find(bg => bg.filename === diff.bgFile)?.file ?? null
        : null;

    audioManager.setTimingPoints(formattedTimingPoints);

    setMapData(prev => {
      const newData: EditorMapData = {
        ...prev,
        mapsetId: overrideMapsetId || rtmData.mapsetId,
        metadata: {
          ...prev.metadata,
          title: rtmData.songName,
          artist: rtmData.artistName,
          creator: rtmData.mapper || user?.profile?.username || '',
          description: rtmData.description,
          tags: rtmData.tags,
          language: rtmData.language,
          explicit: rtmData.explicit,
          previewTime: rtmData.previewTime,
          audioFile: rtmData.audioFile,
          backgroundFile: mapsetBackground?.file || null,
          videoFile: rtmData.videoFile?.file || null,
          videoStartTime: rtmData.videoStartTime,
          duration: audioInfo.duration,
          audioInfo
        },
        difficulties: {}
      };

      // Set inside forEach, which type narrowing doesn't follow
      let firstDiffId = null as string | null;
      let requestedDiffId = null as string | null;
      const importTimestamp = Date.now();

      // Keys for notes saved by column (old files), in the player's layout
      const layoutKeys = (): string[] => (getLayout(settingsManager.get('keyboard.layout')) || KEYBOARD_LAYOUTS.qwerty).rows.flat();

      rtmData.difficulties.forEach((diff, diffIndex) => {
        // The index goes on the end because two difficulties can share a diffId
        const diffId = diff.diffId ? `${diff.diffId}_${diffIndex}` : `imported_diff_${diffIndex}_${importTimestamp}`;

        if (diffIndex === 0) firstDiffId = diffId;
        // The difficulty whoever opened it asked for: by .rtm diffId, or else by name
        if (!requestedDiffId && initialDifficulty && (
          (initialDifficulty.diffId && diff.diffId === initialDifficulty.diffId) ||
          (!initialDifficulty.diffId && initialDifficulty.name && diff.name === initialDifficulty.name)
        )) {
          requestedDiffId = diffId;
        }

        const processedNotes = ((diff.notes || []) as ImportedNote[]).map((note, index) => {
          if (!note.id) note.id = `imported_${diffId}_${index}_${importTimestamp}`;
          if (!note.type) note.type = note.endTime !== undefined ? 'hold' : 'tap';
          if (note.type === 'hold' && note.endTime === undefined && note.startTime !== undefined && note.duration !== undefined) {
            note.endTime = note.startTime + note.duration;
          }
          if (!note.key && note.column !== undefined) note.key = layoutKeys()[note.column] || 'a';
          if (note.key) note.key = note.key.toLowerCase();
          // Stops the approach circle from showing straight away
          if (!note.placedAt) note.placedAt = Date.now() - 10000;
          return note;
        });
        const backgroundFile = ownBackground(diff);

        newData.difficulties[diffId] = {
          id: diffId,
          name: diff.name,
          overallDifficulty: diff.overallDifficulty,
          // Kept for each difficulty for undo/redo
          timingPoints: diff.audioData ? formatTimingPoints(diff) : formattedTimingPoints,
          // Its own song, background and video, for whichever ones it has
          ...(diff.audioData || backgroundFile || diff.videoData ? { ownFiles: true } : {}),
          ...(diff.audioData ? {
            audioFile: diff.audioData,
            duration: ownAudioDurations.get(diff.audioData),
            previewTime: diff.previewTime ?? -1
          } : {}),
          ...(backgroundFile ? { backgroundFile } : {}),
          ...(diff.videoData ? { videoFile: diff.videoData, videoStartTime: diff.videoStartTime || 0 } : {}),
          composedNotes: processedNotes,
          typingSections: diff.typingSections || [],
          // The parser reads these separately from the notes, and each one needs an id here
          bursts: (diff.bursts || []).map((b, i) => ({ ...b, id: b.id ?? `imported_burst_${diffId}_${i}_${importTimestamp}` })),
          ...editorFeatureFlags([...processedNotes, ...(diff.bursts || [])], diff),
          layersEnabled: diff.layersEnabled || false,
          layers: Array.isArray(diff.layers) && diff.layers.length ? diff.layers : createDefaultLayers(),
          bookmarks: Array.isArray(diff.bookmarks) ? diff.bookmarks : [],
        };
      });

      // Open on the difficulty asked for, else the first one
      if (requestedDiffId || firstDiffId) {
        newData.currentDifficulty = (requestedDiffId || firstDiffId)!;
      }

      return newData;
    }, true); // Don't add file uploads to the history

    if (rtmData.hitsoundsData) {
      await loadCustomHitsoundsFromRTM(rtmData.hitsoundsData);
    } else {
      const { default: hitsoundManager } = await import('../../managers/hitsoundManager');
      hitsoundManager.clearCustomHitsounds();
    }

    audioManager.setMetronomeEnabled(false);
    setAudioState(prev => ({
      ...prev, metronomeEnabled: false, duration: audioInfo.duration
    }));
  } catch (error) {
    console.error(error);
    throw new Error(`Failed to load .rtm file: ${(error as Error).message}`);
  }
}

export async function handleOszUpload<A extends object>(file: File | ArrayBuffer, { setMapData, setAudioState }: {
  setMapData: SetMapData;
  setAudioState: SetEditorAudioState<A>;
}): Promise<void> {
  try {
    const { metadata, timingPoints } = await parseOszFile(file);
    const audioInfo = await audioManager.loadAudioFile(metadata.audioFile);

    // Notes snap to timing.time, so OSZ_IMPORT_TIMING_OFFSET_SEC carries through to judged startTimes
    const formattedTimingPoints = timingPoints.length > 0
      ? timingPoints.map(tp => ({ ...tp, time: tp.time + OSZ_IMPORT_TIMING_OFFSET_SEC }))
      : [{ id: Date.now(), time: 0, bpm: 120, timeSignature: [4, 4] as [number, number] }];

    audioManager.setTimingPoints(formattedTimingPoints);

    setMapData(prev => ({
      ...prev,
      metadata: {
        ...prev.metadata,
        title: metadata.title || '',
        artist: metadata.artist || '',
        tags: metadata.tags || '',
        previewTime: normalizePreviewTime(metadata.previewTime),
        audioFile: metadata.audioFile,
        backgroundFile: metadata.backgroundFile,
        videoFile: metadata.videoFile || null,
        videoStartTime: metadata.videoStartTime || 0,
        duration: audioInfo.duration,
        audioInfo: { sampleRate: audioInfo.sampleRate, channels: audioInfo.channels }
      },
      difficulties: {
        ...prev.difficulties,
        [prev.currentDifficulty]: {
          ...prev.difficulties[prev.currentDifficulty],
          overallDifficulty: 5, // osu! OD isn't read on import; use the editor default
          timingPoints: formattedTimingPoints // Kept for each difficulty for undo/redo
        }
      }
    }), true); // Don't add file uploads to the history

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

    audioManager.setTimeUpdateCallback((state) => {
      setAudioState(prev => ({ ...prev, ...state }));
    });
  } catch (error) {
    console.error(error);
    throw new Error(`Failed to process .osz file: ${(error as Error).message}`);
  }
}

// The hitsound manager reads something shaped like JSZip, so we wrap the buffers in one
async function loadCustomHitsoundsFromRTM(hitsoundsData: HitsoundBuffers): Promise<void> {
  try {
    const { default: hitsoundManager } = await import('../../managers/hitsoundManager');

    // Just the parts of a JSZip entry the loader reads
    const files: Record<string, { name: string; async(type: string): Promise<ArrayBuffer | Blob> }> = {};
    hitsoundsData.forEach((arrayBuffer, filename) => {
      const name = `hitsounds/${filename}`;
      files[name] = {
        name,
        async async(type: string) {
          if (type === 'arraybuffer') return arrayBuffer;
          if (type === 'blob') return new Blob([arrayBuffer]);
          throw new Error(`Unsupported type: ${type}`);
        }
      };
    });
    const mockZip = {
      files,
      forEach: (callback: (path: string, entry: typeof files[string]) => void) => Object.keys(files).forEach(path => callback(path, files[path])),
      file: (path: string) => files[path] || null
    };

    const result = await hitsoundManager.loadCustomHitsounds(mockZip);
    if (!result.success) console.error(result.error);
  } catch (error) {
    console.error(error);
  }
}
