// Stops stray modifier keys from taking you out of a play by cancelling their defaults, which
// doesn't affect judging since the game reads event.key

// 'OS' is what Firefox used to call the Win key
const BARE_KEYS = new Set(['Alt', 'AltGraph', 'Control', 'Meta', 'OS', 'Tab', 'ContextMenu']);

export const suppressDuringPlay = (event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey'>): boolean =>
  BARE_KEYS.has(event.key) || event.ctrlKey || event.altKey || event.metaKey;

export const isActivePlay = ({ started, showPauseMenu, showFailMenu, showScoreScreen }: {
  started: unknown; showPauseMenu: boolean; showFailMenu: boolean; showScoreScreen: boolean;
}): boolean =>
  !!started && !showPauseMenu && !showFailMenu && !showScoreScreen;
