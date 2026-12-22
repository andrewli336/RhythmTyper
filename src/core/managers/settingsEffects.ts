// What a setting change does to the long-lived managers, beyond saving it
// It runs whatever made the change, such as the panel, a reset, an import or the mods menu,
// so a reset can't leave old volumes behind

import settingsManager from './settingsManager';
import hitsoundManager from './hitsoundManager';
import { backgroundMusicManager } from './backgroundMusicManager';
import { audioManager } from './audioManager';
import { applyTheme } from '../rendering/applyTheme';
import { setClassicTimelineLayout } from '../../constants/uiConstants';
import type { VolumeChannel } from './settingsManager';

// Which managers cache each volume, besides audioManager
// soundManager reads its volumes as it plays
const refreshHitsounds = () => hitsoundManager.updateVolume();
const refreshMusic = () => backgroundMusicManager.updateVolume();
const VOLUME_REFRESHERS: Record<'masterVolume' | VolumeChannel, (() => void)[]> = {
  masterVolume: [refreshHitsounds, refreshMusic],
  hitsoundVolume: [refreshHitsounds],
  musicVolume: [refreshMusic],
  buttonVolume: [],
  metronomeVolume: [],
};

const refreshVolumes = (key: string) => {
  const refreshers: (() => void)[] | undefined = key === '*'
    ? VOLUME_REFRESHERS.masterVolume : VOLUME_REFRESHERS[key as keyof typeof VOLUME_REFRESHERS];
  if (!refreshers) return;
  refreshers.forEach(refresh => refresh());
  audioManager.updateVolumes();
};

settingsManager.subscribe('audio', (_category, key) => refreshVolumes(key));

settingsManager.subscribe('ui', (_category, key) => {
  if (key === '*' || key === 'themeBackground' || key === 'themeAccent') applyTheme();
});

// The editor timeline's height depends on its style (uiConstants TIMELINE)
const applyTimelineLayout = () => setClassicTimelineLayout(settingsManager.get('editor', 'classicTimeline'));
applyTimelineLayout();
settingsManager.subscribe('editor', (_category, key) => {
  if (key === '*' || key === 'classicTimeline') applyTimelineLayout();
});
