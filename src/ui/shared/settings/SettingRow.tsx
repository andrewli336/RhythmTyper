import styles from './SettingsCommon.module.css';
import type { LooseSettings } from '../../../core/managers/settingsSchema';
import type { SettingsRow, SettingsRowCtx } from './settingsRows';
import { SettingToggle, SettingSlider, SettingSelect, OffsetSlider } from './SettingControls';

interface SettingRowProps {
  row: SettingsRow;
  ctx: SettingsRowCtx;
}

const SettingRow = ({ row, ctx }: SettingRowProps) => {
  const { settings, set, limits, custom } = ctx;
  if (row.visibleWhen && !row.visibleWhen(settings)) return null;
  if (row.kind === 'custom') return custom[row.id] ?? null;

  const [category, key] = row.path.split('.') as [keyof typeof settings, string];
  // The row's kind tells us what kind of value its setting holds
  const value = (settings as unknown as LooseSettings)[category]![key] as never;
  const label = typeof row.label === 'function' ? row.label(ctx) : row.label;
  const onChange = (next: unknown) => (row.onChange
    ? (row.onChange as (value: unknown, rowCtx: SettingsRowCtx) => void)(next, ctx)
    : set(row.path, next as never));

  switch (row.kind) {
    case 'toggle':
      return (
        <SettingToggle
          label={label} title={row.title}
          checked={value} onChange={onChange}
          uiScale={settings.ui.scale}
        />
      );
    case 'slider': {
      const range = limits(category, key);
      return (
        <SettingSlider
          label={label} title={row.title} hint={row.hint}
          min={range.min} max={row.max ? row.max(settings) : range.max} step={row.step}
          value={value} onChange={onChange}
          display={row.format(value)} displayClass={row.displayClass}
          disabled={row.disabledWhen?.(settings) ?? false}
        />
      );
    }
    case 'offset':
      return (
        <OffsetSlider
          label={label} title={row.title} hint={row.hint}
          value={value} onChange={onChange}
          limits={limits(category, key)}
        />
      );
    case 'select':
      return (
        <SettingSelect
          label={label}
          value={row.shown ? row.shown(value) : value}
          onChange={(next) => onChange(row.parse ? row.parse(next) : next)}
        >
          {row.options.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </SettingSelect>
      );
    case 'color':
      return (
        <div className={styles.settingItem}>
          <label className={styles.settingLabel}>{label}</label>
          <input
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className={styles.colorInput}
          />
        </div>
      );
    default:
      throw new Error(`Unknown settings row kind: ${(row as { kind: string }).kind}`);
  }
};

export default SettingRow;
