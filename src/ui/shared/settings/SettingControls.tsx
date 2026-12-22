import type { ReactNode } from 'react';
import styles from './SettingControls.module.css';
import common from './SettingsCommon.module.css';
import type { Limits } from '../../../constants/settingLimits';

// They all take the NEW VALUE, not the change event

interface SettingToggleProps {
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  uiScale: number;
  title?: string;
}

export const SettingToggle = ({ label, checked, onChange, uiScale, title }: SettingToggleProps) => (
  <div className={common.settingItem}>
    <label className={common.settingLabel} title={title}>{label}</label>
    <label className={styles.toggleContainer}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className={styles.toggleInput}
      />
      <span
        className={styles.toggleSlider}
        style={{ backgroundColor: checked ? 'var(--accent-primary)' : 'var(--border-primary)' }}
      >
        <span
          className={styles.toggleThumb}
          style={{ transform: checked ? `translateX(calc(26px * ${uiScale}))` : 'translateX(0px)' }}
        ></span>
      </span>
    </label>
  </div>
);

// The options are the children, and `onChange` gets the value as a string
interface SettingSelectProps {
  label: ReactNode;
  value: string | number;
  onChange: (value: string) => void;
  children: ReactNode;
}

export const SettingSelect = ({ label, value, onChange, children }: SettingSelectProps) => (
  <div className={common.settingItem}>
    <label className={common.settingLabel}>{label}</label>
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={common.select}
    >
      {children}
    </select>
  </div>
);

const SettingHint = ({ children }: { children: ReactNode }) => (
  <div className={`${common.settingItem} ${common.flexWrap}`}>
    <label className={common.settingLabelSmall}>{children}</label>
  </div>
);

// `min`/`max`/`step` get passed straight through, and `onChange` gets a number
interface SettingSliderProps {
  label: ReactNode;
  min: number | string;
  max: number | string;
  step?: number | string;
  value: number;
  onChange: (value: number) => void;
  display?: ReactNode;
  displayClass?: string;
  disabled?: boolean;
  title?: string;
  hint?: ReactNode;
  children?: ReactNode;
}

export const SettingSlider = ({
  label, min, max, step, value, onChange, display,
  displayClass = 'valueDisplay', disabled = false, title, hint, children
}: SettingSliderProps) => (
  <>
    <div className={common.settingItem}>
      <label className={common.settingLabel} title={title}>{label}</label>
      <input
        type="range"
        min={min}
        max={max}
        {...(step !== undefined ? { step } : {})}
        value={value}
        className={common.slider}
        onChange={(e) => onChange(Number(e.target.value))}
        disabled={disabled}
      />
      {display !== undefined && <span className={common[displayClass]}>{display}</span>}
      {children}
    </div>
    {hint && <SettingHint>{hint}</SettingHint>}
  </>
);

// Shows and nudges the value kept inside `limits`, because a stored value outside them
// would leave the buttons stuck
interface OffsetSliderProps {
  label: ReactNode;
  value: number;
  onChange: (value: number) => void;
  limits: Limits;
  hint?: ReactNode;
  title?: string;
}

export const OffsetSlider = ({ label, value, onChange, limits, hint, title }: OffsetSliderProps) => {
  const shown = Math.min(limits.max, Math.max(limits.min, value));
  return (
    <SettingSlider
      label={label} title={title} hint={hint}
      min={limits.min} max={limits.max} step={1}
      value={shown}
      onChange={onChange}
      display={<>{shown > 0 ? '+' : ''}{shown}ms</>}
    >
      <button
        className={styles.offsetButton}
        style={{ marginLeft: 0 }}
        onClick={() => onChange(Math.max(limits.min, shown - 1))}
      >
        -
      </button>
      <button
        className={styles.offsetButton}
        onClick={() => onChange(Math.min(limits.max, shown + 1))}
      >
        +
      </button>
    </SettingSlider>
  );
};
