import { useSkin } from '../../../hooks/useSkin';
import type { SkinType } from '../../../core/rendering/skinParser';
import { useSkinManagement } from '../../../hooks/settings/useSkinManagement';
import { Icon } from '../Icon';
import styles from './SkinPicker.module.css';
import common from './SettingsCommon.module.css';

interface SkinPickerProps {
  onColorSkinOpen: () => void;
}

const SkinPicker = ({ onColorSkinOpen }: SkinPickerProps) => {
  const { activeSkin, customColors, uploadedSkins, setDefaultSkin, setCustomColorsSkin, loadRtsSkin, selectUploadedSkin, deleteUploadedSkin } = useSkin();
  const { fileInputRef, handleSkinFileUpload } = useSkinManagement(loadRtsSkin);
  const uploadedNames = Object.keys(uploadedSkins);

  const skinTypeClass = (type: SkinType) =>
    `${styles.skinTypeButton} ${activeSkin.type === type ? styles.skinTypeActive : ''}`;

  return (
    <div className={styles.skinSection}>
      <h5 className={`${common.sectionTitle} ${common.sectionTitleSmall}`}>Keyboard skin</h5>

      <button className={skinTypeClass('default')} onClick={setDefaultSkin}>
        <span>Default skin</span>
        {activeSkin.type === 'default' && <Icon name="check" size={16} />}
      </button>

      <button className={skinTypeClass('custom')} onClick={() => setCustomColorsSkin(customColors)}>
        <span>Custom skin</span>
        {activeSkin.type === 'custom' && <Icon name="check" size={16} />}
      </button>

      {uploadedNames.length > 0 && (
        <button
          className={skinTypeClass('rts')}
          onClick={() => selectUploadedSkin(uploadedNames[0]!)}
        >
          <span>RTS skins ({uploadedNames.length})</span>
          {activeSkin.type === 'rts' && <Icon name="check" size={16} />}
        </button>
      )}

      {activeSkin.type === 'rts' && uploadedNames.length > 0 && (
        <div className={`${common.settingItem} ${common.settingItemSmallGap}`}>
          <label className={common.settingLabel}>Active skin</label>
          <div className={styles.flexGap} style={{ flex: 1 }}>
            <select
              value={activeSkin.name}
              onChange={(e) => {
                if (e.target.value) {
                  selectUploadedSkin(e.target.value).catch((error) => console.error(error));
                }
              }}
              className={`${common.select} ${styles.selectFull}`}
            >
              {uploadedNames.map(skinName => (
                <option key={skinName} value={skinName}>
                  {skinName}
                </option>
              ))}
            </select>
            <button
              className={styles.deleteButton}
              onClick={() => {
                if (confirm(`Delete skin "${activeSkin.name}"?`)) {
                  deleteUploadedSkin(activeSkin.name);
                }
              }}
            >
              <Icon name="trash" size={18} />
            </button>
          </div>
        </div>
      )}

      <button
        className={common.uploadButton}
        onClick={() => fileInputRef.current?.click()}
      >
        Upload new RTS/ZIP skin
      </button>

      <input
        ref={fileInputRef}
        type="file"
        accept=".rts,.zip"
        onChange={handleSkinFileUpload}
        className={styles.fileInput}
      />

      {activeSkin.type === 'custom' && (
        <button
          className={common.uploadButton}
          onClick={onColorSkinOpen}
        >
          Edit custom skin
        </button>
      )}
    </div>
  );
};

export default SkinPicker;
