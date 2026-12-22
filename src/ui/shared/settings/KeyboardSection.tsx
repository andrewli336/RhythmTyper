import type { RefObject } from 'react';
import type { SettingPath } from '../../../core/managers/settingsSchema';
import type { LayoutEditData } from '../../../hooks/settings/useKeyboardCustomization';
import type { SettingsRowCtx } from './settingsRows';
import { getLayoutOptions, getLayout, loadCustomLayouts } from '../../../core/systems/keyboard/keyboardLayouts';
import settingsManager from '../../../core/managers/settingsManager';
import styles from './KeyboardSection.module.css';
import common from './SettingsCommon.module.css';
import { SettingSlider, SettingSelect } from './SettingControls';
import SettingRow from './SettingRow';
import { KEYBOARD_ROWS_BEFORE_ROW_OFFSETS, KEYBOARD_ROWS_AFTER_ROW_OFFSETS } from './settingsRows';

// What "Reset keyboard settings" resets, which is everything this section shows
const RESET_PATHS: readonly SettingPath[] = [
  'keyboard.layout', 'keyboard.size', 'keyboard.spacing', 'keyboard.rowSpacing', 'keyboard.offsetX',
  'keyboard.offsetY', 'keyboard.rowOffsets', 'keyboard.split', 'ui.urBarScale',
];

const buttonMargin = (bottomPx: number) => ({
  marginTop: 'calc(4px * var(--ui-scale, 1))',
  marginBottom: `calc(${bottomPx}px * var(--ui-scale, 1))`
});

// The layout dropdown re-renders with the panel, which reads every setting, so a saved
// layout shows straight away
interface KeyboardSectionProps {
  ctx: SettingsRowCtx;
  onCustomLayoutOpen: (layoutData: LayoutEditData | null) => void;
  previewCanvasRef: RefObject<HTMLCanvasElement | null>;
}

const KeyboardSection = ({ ctx, onCustomLayoutOpen, previewCanvasRef }: KeyboardSectionProps) => {
  const keyboard = ctx.settings.keyboard;
  const setLayout = (layoutId: string) => ctx.set('keyboard', 'layout', layoutId);

  const editCustomLayout = () => {
    const layout = getLayout(keyboard.layout);
    if (layout) {
      const customLayouts = loadCustomLayouts();
      const layoutData = customLayouts[keyboard.layout];
      if (layoutData) {
        const inputKeys = layout.rows.flat().join('');
        const displayKeys = layout.displayRows.flat().join('');
        const editData: LayoutEditData = {
          id: keyboard.layout,
          name: layoutData.name,
          inputKeys,
          displayKeys,
          // Not there when the layout plays the number row as 1-0
          numberKeys: layout.numberRow ? layout.numberRow.join('') : '',
          numberDisplayKeys: layout.numberDisplayRow ? layout.numberDisplayRow.join('') : ''
        };
        onCustomLayoutOpen(editData);
      }
    }
  };

  const deleteCustomLayout = () => {
    const customLayouts = loadCustomLayouts();
    const layoutData = customLayouts[keyboard.layout];
    const layoutName = layoutData?.name || 'this layout';

    if (confirm(`Are you sure you want to delete "${layoutName}"? This cannot be undone.`)) {
      const layouts = loadCustomLayouts();
      delete layouts[keyboard.layout];
      settingsManager.set('layouts.customLayouts', layouts);

      setLayout('qwerty');
    }
  };

  return (
    <div className={common.settingsSection}>
      <h4 className={common.sectionTitle}>Keyboard</h4>

      <SettingSelect
        label="Keyboard layout"
        value={keyboard.layout}
        onChange={setLayout}
      >
        {getLayoutOptions().map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </SettingSelect>

      {keyboard.layout.startsWith('custom_') && (
        <>
          <button className={common.uploadButton} onClick={editCustomLayout} style={buttonMargin(4)}>
            Edit custom layout
          </button>

          <button className={common.uploadButton} onClick={deleteCustomLayout} style={buttonMargin(4)}>
            Delete Custom Layout
          </button>
        </>
      )}

      <button
        className={common.uploadButton}
        onClick={() => onCustomLayoutOpen(null)}
        style={buttonMargin(16)}
      >
        Create custom layout
      </button>

      <div className={styles.previewContainer}>
        <label className={styles.previewLabel}>Preview</label>
        <canvas
          ref={previewCanvasRef}
          width={356}
          height={200}
          className={styles.previewCanvas}
        />
      </div>

      {KEYBOARD_ROWS_BEFORE_ROW_OFFSETS.map((row) => <SettingRow key={row.path} row={row} ctx={ctx} />)}
      {[0, 1, 2].map((row) => (
        <SettingSlider
          key={row}
          label={`Row ${row + 1} offset`}
          min="0" max="3.0" step="0.05"
          value={keyboard.rowOffsets[row]}
          onChange={(value) => ctx.set('keyboard', 'rowOffsets', keyboard.rowOffsets.with(row, value))}
          display={<>{keyboard.rowOffsets[row].toFixed(2)}</>}
        />
      ))}
      {KEYBOARD_ROWS_AFTER_ROW_OFFSETS.map((row) => <SettingRow key={row.path} row={row} ctx={ctx} />)}

      <button
        className={styles.resetButton}
        onClick={() => settingsManager.resetPaths(RESET_PATHS)}
      >
        Reset keyboard settings to defaults
      </button>
    </div>
  );
};

export default KeyboardSection;
