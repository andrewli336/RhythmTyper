// The controls every tab shares, like back, the tab buttons, the timeline and playback, as a scene
// They're hit-tested before the tab's own controls, which is safe because none overlap
// editorChrome.test.ts checks that
import { UI_ELEMENTS } from '../../../../constants/uiConstants';
import type { EditorTab } from '../../../../constants/ui/editorElements';
import type { SceneNode } from '../scene';
import type { SetupMode } from '../setup/setupTabLayout';

export type EditorTabId = EditorTab['id'];

// What decides which tabs can be opened
interface TabAvailability {
  setupMode?: SetupMode;
  hasAudioFile?: boolean;
}

// Closed tabs are greyed out, can't be clicked and are skipped by the Tab key
// Timing and Compose need a song, and the setup-choice screen only opens Setup
export function tabAvailable(tab: EditorTabId, { setupMode = 'editor', hasAudioFile = false }: TabAvailability): boolean {
  if (setupMode === 'choice') return tab === 'setup';
  if (tab === 'timing' || tab === 'compose') return hasAudioFile;
  return true;
}

// The next open tab in draw order, wrapping, or `current` itself when no other is open
export function nextAvailableTab(current: EditorTabId, direction: number, availability: TabAvailability): EditorTabId {
  const ids = UI_ELEMENTS.tabs.map(tab => tab.id);
  const start = Math.max(0, ids.indexOf(current));
  for (let step = 1; step < ids.length; step++) {
    const id = ids[(((start + direction * step) % ids.length) + ids.length) % ids.length]!;
    if (tabAvailable(id, availability)) return id;
  }
  return current;
}

// tab: the tab that a tab button opens
export interface ChromeSceneNode extends SceneNode {
  tab?: EditorTabId;
}

export function editorChromeScene({ hasAudio = false, hasBookmarks = false, ...tabs }: { hasAudio?: boolean; hasBookmarks?: boolean } & TabAvailability): ChromeSceneNode[] {
  const U = UI_ELEMENTS;
  return [
    { id: 'back', rect: U.backButton, enabled: true },
    ...U.tabs.map(tab => ({ id: tab.id, tab: tab.id, rect: tab, enabled: tabAvailable(tab.id, tabs) })),
    { id: 'time-text', rect: U.timeTextCenter, enabled: hasAudio },
    { id: 'timeline', rect: U.timeline, enabled: hasAudio },
    { id: 'timeline-zoom-in', rect: U.timelineZoomIn, enabled: hasAudio },
    { id: 'timeline-zoom-out', rect: U.timelineZoomOut, enabled: hasAudio },
    { id: 'playback-speed-slider', rect: U.playbackSpeedSlider, enabled: hasAudio },
    { id: 'preserve-pitch-toggle', rect: U.preservePitchToggle, enabled: hasAudio },
    { id: 'waveform-toggle', rect: U.waveformToggle, enabled: hasAudio },
    { id: 'toggle-show-bookmarks', rect: U.showBookmarksToggle, enabled: hasAudio && hasBookmarks },
  ];
}
