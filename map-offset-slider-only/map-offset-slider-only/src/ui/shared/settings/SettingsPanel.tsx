import { useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { SessionUser } from '../../../core/services/auth';
import type { SettingCategory } from '../../../core/managers/settingsSchema';
import type { LayoutEditData } from '../../../hooks/settings/useKeyboardCustomization';
import { useSkin } from '../../../hooks/useSkin';
import { useAllSettings, updateSetting } from '../../../hooks/useSetting';
import { useKeyboardPreview } from '../../../hooks/settings/useKeyboardPreview';
import { useEscapeToClose } from '../../../hooks/useModalDismiss';
import { Icon } from '../Icon';
import styles from './SettingsPanel.module.css';
import common from './SettingsCommon.module.css';
import { getLimits } from '../../../constants/settingLimits';
import { SETTINGS_SECTIONS, type SettingsRow, type SettingsRowCtx } from './settingsRows';
import { filterSections, footerMatches } from './settingsSearch';
import SettingRow from './SettingRow';
import SkinPicker from './SkinPicker';
import MapOffsetRow from './MapOffsetRow';
import KeybindsSection from './KeybindsSection';
import KeyboardSection from './KeyboardSection';
import SettingsFooter from './SettingsFooter';

interface SettingsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onColorSkinOpen: () => void;
  onCustomLayoutOpen: (layoutData: LayoutEditData | null) => void;
  user: SessionUser | null | undefined;
  selectedMapOnlineOffset?: number | null;
  selectedMapsetId?: string | null;
}

// The slide-out settings panel, drawn from settingsRows.ts
const SettingsPanel = ({
  isOpen,
  onClose,
  onColorSkinOpen,
  onCustomLayoutOpen,
  user,
  // The online offset (ms) of the map selected in song select, or null if no map is selected
  selectedMapOnlineOffset = null,
  selectedMapsetId = null
}: SettingsPanelProps) => {
  const { activeSkin } = useSkin();
  const settings = useAllSettings();
  const { previewCanvasRef } = useKeyboardPreview(isOpen, settings, activeSkin);

  // The search starts empty every time the panel opens
  const [query, setQuery] = useState('');
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (!isOpen) setQuery('');
  }

  // Every key is there, because SettingsManager merges the schema defaults in on load
  const limits = (category: SettingCategory, key: string) => getLimits(category, key, settings.game.extendedLimits);

  const ctx: SettingsRowCtx = {
    settings,
    set: updateSetting,
    limits,
    selectedMapOnlineOffset,
    custom: {
      skinPicker: <SkinPicker onColorSkinOpen={onColorSkinOpen} />,
      mapOffset: <MapOffsetRow mapsetId={selectedMapsetId} limits={limits('timing', 'audioOffset')} />,
    },
  };

  const customSections = {
    keybinds: <KeybindsSection key="keybinds" keybinds={settings.keybinds} />,
    keyboard: (
      <KeyboardSection
        key="keyboard"
        ctx={ctx}
        onCustomLayoutOpen={onCustomLayoutOpen}
        previewCanvasRef={previewCanvasRef}
      />
    ),
  };

  const labelOf = (row: SettingsRow) => (typeof row.label === 'function' ? row.label(ctx) : row.label);
  const sections = filterSections(SETTINGS_SECTIONS, query, labelOf);

  // Escape clears the search first, then closes the panel
  useEscapeToClose(isOpen, () => {
    if (query) setQuery('');
    else onClose();
  });

  // Keys typed here belong to the search, and none of them reach a screen's hotkeys
  const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => e.stopPropagation();

  return (
    <div
      className={styles.settingsPanel}
      style={{
        transform: isOpen ? 'translateX(0)' : 'translateX(-100%)',
        '--ui-scale': settings.ui.scale
      } as CSSProperties}
      onWheel={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onMouseMove={(e) => e.stopPropagation()}
    >
      <div className={styles.settingsPanelHeader}>
        <h3 className={styles.settingsTitle}>Settings</h3>
        <button className={styles.closeButton} onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>

      <div className={styles.searchBar}>
        <Icon name="search" size={16} />
        <input
          type="search"
          className={styles.searchInput}
          placeholder="Search settings"
          aria-label="Search settings"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleSearchKeyDown}
        />
      </div>

      <div className={styles.settingsContent}>
        {sections.length === 0 && !footerMatches(query) && (
          <p className={styles.searchEmpty}>No settings found</p>
        )}
        {sections.map((section) => section.custom ? customSections[section.custom] : (
          <div key={section.id} className={common.settingsSection}>
            <h4 className={common.sectionTitle}>{section.title}</h4>
            {section.rows.map((row) => (
              <SettingRow key={row.path ?? row.id} row={row} ctx={ctx} />
            ))}
          </div>
        ))}
        {footerMatches(query) && <SettingsFooter user={user} />}
      </div>

    </div>
  );
};

export default SettingsPanel;
