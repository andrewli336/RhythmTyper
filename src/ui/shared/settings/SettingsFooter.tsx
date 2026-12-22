import { useRef, type ChangeEvent } from 'react';
import type { SessionUser } from '../../../core/services/auth';
import settingsManager from '../../../core/managers/settingsManager';
import { useSkin } from '../../../hooks/useSkin';
import { downloadFile } from '../../../lib/utils/downloadFile';
import styles from './SettingsFooter.module.css';

// The skin is reloaded here because its uploaded files are kept outside the settings
// Everything else reacts to the settings store by itself
interface SettingsFooterProps {
  user: SessionUser | null | undefined;
}

const SettingsFooter = ({ user }: SettingsFooterProps) => {
  const { reloadFromStorage } = useSkin();
  const importInputRef = useRef<HTMLInputElement>(null);

  const handleExportSettings = () => {
    const data = settingsManager.exportSettings();
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const username = user?.profile?.username || 'guest';
    downloadFile(blob, `${username}_rt_settings_${new Date().toISOString().slice(0, 10)}.json`);
  };

  const handleImportSettings = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const data: unknown = JSON.parse(event.target!.result as string);
        const result = settingsManager.importSettings(data);
        if (result.success) await reloadFromStorage();
      } catch {
        // Invalid JSON, so just ignore it
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleResetToDefaults = () => {
    if (!confirm('Are you sure you want to reset all settings to defaults?')) {
      return;
    }

    settingsManager.resetAll();
    settingsManager.clearUploadedSkins();
    reloadFromStorage().catch((error) => console.error(error));
  };

  return (
    <div className={styles.resetFooter}>
      <button
        className={styles.resetAllButton}
        onClick={handleResetToDefaults}
      >
        Reset all to default
      </button>
      <button
        className={styles.exportButton}
        onClick={handleExportSettings}
      >
        Export settings
      </button>
      <button
        className={styles.importButton}
        onClick={() => importInputRef.current?.click()}
      >
        Import settings
      </button>
      <input
        ref={importInputRef}
        type="file"
        accept=".json"
        onChange={handleImportSettings}
        style={{ display: 'none' }}
      />
    </div>
  );
};

export default SettingsFooter;
