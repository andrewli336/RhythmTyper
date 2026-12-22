import { useKeybinds, type KeybindName } from '../../../hooks/settings/useKeybinds';
import { updateSetting } from '../../../hooks/useSetting';
import type { SettingsCategoryValues } from '../../../core/managers/settingsSchema';
import { UNBOUND, formatKeybind } from '../../../lib/utils/keybindLabel';
import styles from './KeybindsSection.module.css';
import common from './SettingsCommon.module.css';

// The keybind rows, keyed by their settings.keybinds key
const KEYBINDS: readonly { type: KeybindName; label: string; defaultLabel: string }[] = [
  { type: 'escape', label: 'Pause/exit key', defaultLabel: 'Escape' },
  { type: 'retry', label: 'Quick retry key', defaultLabel: '`' },
  { type: 'pause', label: 'Pause music key', defaultLabel: 't' },
  { type: 'fullscreen', label: 'Fullscreen key', defaultLabel: 'f' },
  { type: 'select', label: 'Select/play key', defaultLabel: 'Enter' },
  { type: 'randomSelection', label: 'Random selection key', defaultLabel: 'Tab' },
  { type: 'freeTyping', label: 'Free typing key', defaultLabel: 'None' },
  { type: 'leaderboard', label: 'Toggle leaderboard', defaultLabel: 'None' },
];

interface KeybindsSectionProps {
  keybinds: SettingsCategoryValues<'keybinds'>;
}

const KeybindsSection = ({ keybinds }: KeybindsSectionProps) => {
  const { recordingType, startRecording, clearKeybind } = useKeybinds(updateSetting);

  return (
    <div className={common.settingsSection}>
      <h4 className={common.sectionTitle}>Keybinds</h4>
      {KEYBINDS.map(({ type, label, defaultLabel }) => (
        <div key={type} className={common.settingItem}>
          <label className={`${common.settingLabel} ${common.settingLabelWide}`}>{label}</label>
          <div className={styles.keybindControls}>
            <button
              className={`${styles.keybindButton} ${recordingType === type ? styles.keybindButtonActive : ''} ${keybinds[type] === UNBOUND ? styles.keybindButtonUnbound : ''}`}
              onClick={() => startRecording(type)}
              onContextMenu={(e) => { e.preventDefault(); clearKeybind(type); }}
              title="Click to rebind · Right-click to clear"
            >
              {recordingType === type ? 'Press a key...' : formatKeybind(keybinds[type])}
            </button>
            <span className={`${common.valueDisplay} ${common.keybindDefaultText}`}>
              Default: {defaultLabel}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
};

export default KeybindsSection;
