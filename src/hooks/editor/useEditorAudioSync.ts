// Keeps audioManager in step with the open editor: the editor's music volume, the
// open difficulty's timing points, and its song
import { useEffect } from 'react';
import { audioManager } from '../../core/managers/audioManager';
import { editorAudio } from '../../core/systems/editor/editorFiles';
import settingsManager from '../../core/managers/settingsManager';
import type { EditorAudioState, EditorMapData, StateSetter } from '../../core/systems/editor/editorDocument';

export function useEditorAudioSync({ mapData, setAudioState }: { mapData: EditorMapData; setAudioState: StateSetter<EditorAudioState> }) {
  // The absolute editor music volume, cleared on exit so the menu and gameplay aren't affected
  useEffect(() => {
    audioManager.setMusicVolumeOverride(settingsManager.get('editor.musicVolume'));
    return () => audioManager.clearMusicVolumeOverride();
  }, []);

  const currentTimingPoints = mapData.difficulties?.[mapData.currentDifficulty]?.timingPoints;
  useEffect(() => {
    if (currentTimingPoints !== undefined) audioManager.setTimingPoints(currentTimingPoints);
  }, [currentTimingPoints]);

  // A difficulty with its own audio has its own song, so switching to it loads that song
  const currentSong = editorAudio(mapData).audioFile;
  useEffect(() => {
    if (!currentSong) {
      if (audioManager.isPlaying) audioManager.pause();
      return;
    }
    if (audioManager.loadedFile === currentSong) return;
    let cancelled = false;
    audioManager.loadAudioFile(currentSong as Blob).then(info => {
      if (cancelled) return;
      const points = mapData.difficulties?.[mapData.currentDifficulty]?.timingPoints;
      if (points?.length) audioManager.setTimingPoints(points);
      setAudioState(prev => ({ ...prev, duration: info.duration, currentTime: 0, progress: 0 }));
    }).catch(err => console.error(err));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a song change should reload it
  }, [currentSong]);
}
