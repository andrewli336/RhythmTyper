import { useState, useEffect, useCallback } from 'react';
import { UNBOUND } from '../../lib/utils/keybindLabel';
import type { SettingKey } from '../../core/managers/settingsSchema';
import { useEscapeToClose } from '../useModalDismiss';

export type KeybindName = SettingKey<'keybinds'>;

interface UseKeybindsResult {
  recordingType: KeybindName | null;
  startRecording: (type: KeybindName | null) => void;
  clearKeybind: (type: KeybindName) => void;
}

// Records the next key pressed as the keybind named by `recordingType` (e.g. 'escape')
export const useKeybinds = (
  updateSetting: (category: 'keybinds', key: KeybindName, value: string) => unknown,
): UseKeybindsResult => {
  const [recordingType, setRecordingType] = useState<KeybindName | null>(null);

  useEffect(() => {
    if (!recordingType) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      updateSetting('keybinds', recordingType, e.key);
      setRecordingType(null);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [recordingType, updateSetting]);

  // Recording sits above the settings panel, so the key that would close the panel gets
  // recorded instead, whether that's Escape or the escape keybind
  useEscapeToClose(recordingType !== null, (e) => {
    if (!recordingType) return;
    updateSetting('keybinds', recordingType, e.key);
    setRecordingType(null);
  });

  const clearKeybind = useCallback((type: KeybindName) => {
    updateSetting('keybinds', type, UNBOUND);
    setRecordingType(null);
  }, [updateSetting]);

  return { recordingType, startRecording: setRecordingType, clearKeybind };
};
