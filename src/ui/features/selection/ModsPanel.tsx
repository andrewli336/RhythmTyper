// Ranked mods, then an "Unranked" section with the Custom Rate and Custom OD sliders

import { useState, useEffect, type CSSProperties, type ReactNode } from 'react';
import type { ModDefinition } from '../../../core/systems/mods/modsSystem';
import type { SettingKey, SettingValue } from '../../../core/managers/settingsSchema';
import { modsManager } from "../../../core/systems/mods/modsSystem";
import { modLabel } from "../../../core/systems/mods/modUtils";
import { mapODOf } from "../../../core/systems/mods/runMods";
import { MOD_SETTING_RANGES } from "../../../../shared/scoring/odCalculations";
import settingsManager from "../../../core/managers/settingsManager";
import { useSetting } from '../../../hooks/useSetting';
import { Icon } from '../../shared/Icon';
import styles from './ModsPanel.module.css';

// The shared ranges the server checks a play's values against
const RATE_RANGE = { ...MOD_SETTING_RANGES.rate, step: 0.01 };
const OD_RANGE = { ...MOD_SETTING_RANGES.od, step: 0.1 };

interface SliderRange {
  min: number;
  max: number;
  step: number;
}

interface ModCardProps {
  mod: ModDefinition;
  isActive: boolean;
  isDisabled: boolean;
  onToggle: (modId: string) => void;
  children: ReactNode;
}

function ModCard({ mod, isActive, isDisabled, onToggle, children }: ModCardProps) {
  return (
    <div
      className={`${styles.modCard} ${isActive ? styles.modCardActive : ''} ${isDisabled ? styles.modCardDisabled : ''}`}
      style={{ borderColor: isDisabled ? '#555' : mod.color }}
      onClick={() => !isDisabled && onToggle(mod.id)}
    >
      <div className={styles.modInfo}>
        <div className={styles.modShortName}>{mod.name}</div>
      </div>
      {/* Unranked mods don't have a multiplier to show */}
      {!mod.unranked && (
        <div className={styles.modMultiplier}>
          {mod.scoreMultiplier.toFixed(2)}x
        </div>
      )}
      <div className={styles.modDescription}>
        {mod.description}
      </div>
      {children}
    </div>
  );
}

interface ValueSliderProps {
  range: SliderRange;
  value: number;
  onChange: (value: number) => void;
  format: (value: number) => string;
}

function ValueSlider({ range, value, onChange, format }: ValueSliderProps) {
  return (
    <label className={styles.valueRow} onClick={(e) => e.stopPropagation()}>
      <input
        type="range"
        className={styles.valueSlider}
        min={range.min}
        max={range.max}
        step={range.step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className={styles.valueDisplay}>{format(value)}</span>
    </label>
  );
}

type ActiveMods = ReturnType<typeof modsManager.getActiveMods>;

interface ModsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  restrictedMods?: readonly string[] | null;
  difficulty?: Parameters<typeof mapODOf>[0];
}

function ModsPanel({ isOpen, onClose, restrictedMods, difficulty }: ModsPanelProps) {
  const [activeMods, setActiveMods] = useState<ActiveMods>([]);
  const values = {
    rate: useSetting('mods.customPlaybackRate'),
    preservePitch: useSetting('mods.preservePitch'),
    od: useSetting('mods.customOD'),
  };
  const uiScale = useSetting('ui.scale') || 1.0;

  useEffect(() => {
    const unsubscribe = modsManager.subscribe(setActiveMods);
    setActiveMods(modsManager.getActiveMods());
    return () => { unsubscribe(); };
  }, []);

  useEffect(() => {
    if (isOpen) setActiveMods(modsManager.getActiveMods());
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const escapeKey = settingsManager.get('keybinds.escape');

      if (e.key === escapeKey) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  const handleModToggle = (modId: string) => {
    const turningOn = !modsManager.isModActive(modId);
    // When you turn on a mod that has a value, it starts at "no change"
    // That's 1x for Custom Rate, and the map's own OD for Custom OD
    if (turningOn && modId === 'custom-rate') {
      settingsManager.set('mods.customPlaybackRate', 1.0);
    }
    if (turningOn && modId === 'custom-od') {
      // Snapped to the slider's 0.1 steps and kept inside its range
      const od = Math.round((mapODOf(difficulty) ?? 5) * 10) / 10;
      settingsManager.set('mods.customOD', Math.min(OD_RANGE.max, Math.max(OD_RANGE.min, od)));
    }
    modsManager.toggleMod(modId);
    setActiveMods(modsManager.getActiveMods());
  };

  const handleClearAll = () => {
    modsManager.clearAllMods();
    setActiveMods(modsManager.getActiveMods());
  };

  const setValue = <K extends SettingKey<'mods'>>(key: K) => (value: SettingValue<'mods', K>) => settingsManager.set('mods', key, value);

  if (!isOpen) return null;

  const allMods = modsManager.getAllMods();
  const rankedMods = allMods.filter(mod => !mod.unranked);
  const unrankedMods = allMods.filter(mod => mod.unranked);
  const isActive = (modId: string) => modsManager.isModActive(modId);

  const renderCard = (mod: ModDefinition, children: ReactNode = null) => (
    <ModCard
      key={mod.id}
      mod={mod}
      isActive={isActive(mod.id)}
      isDisabled={!!restrictedMods?.includes(mod.id)}
      onToggle={handleModToggle}
    >
      {children}
    </ModCard>
  );

  // Custom Rate and Custom OD have their value set right on their card
  const valueControls = (mod: ModDefinition) => {
    if (!isActive(mod.id)) return null;
    if (mod.id === 'custom-rate') {
      return (
        <div className={styles.valueControls}>
          <ValueSlider
            range={RATE_RANGE}
            value={values.rate}
            onChange={setValue('customPlaybackRate')}
            format={(v) => `${v.toFixed(2)}x`}
          />
          <div className={styles.valueRow} onClick={(e) => e.stopPropagation()}>
            <button className={styles.valueButton} style={{ marginLeft: 0 }} onClick={() => setValue('customPlaybackRate')(+(values.rate - 0.05).toFixed(2))}>
              -5
            </button>
            <button className={styles.valueButton} style={{ marginLeft: 0 }} onClick={() => setValue('customPlaybackRate')(+(values.rate + 0.05).toFixed(2))}>
              +5
            </button>
          </div>
          <label className={styles.valueRow} onClick={(e) => e.stopPropagation()}>
            <input
              type="checkbox"
              checked={values.preservePitch}
              onChange={(e) => setValue('preservePitch')(e.target.checked)}
            />
            <span className={styles.valueLabel}>Preserve pitch</span>
          </label>
        </div>
      );
    }
    if (mod.id === 'custom-od') {
      return (
        <div className={styles.valueControls}>
          <ValueSlider
            range={OD_RANGE}
            value={values.od}
            onChange={setValue('customOD')}
            format={(v) => v.toFixed(1)}
          />
        </div>
      );
    }
    return null;
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.panel} onClick={(e) => e.stopPropagation()} style={{ '--ui-scale': uiScale } as CSSProperties}>
        <div className={styles.header}>
          <h2 className={styles.title}>Mod Selection</h2>
          <button className={styles.closeButton} onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>

        <div className={styles.multiplierSection}>
          <span className={styles.multiplierLabel}>Score Multiplier:</span>
          <span className={styles.multiplierValue}>
            {modsManager.getScoreMultiplier().toFixed(2)}x
          </span>
        </div>

        <div className={styles.activeModsSection}>
          <div className={styles.activeModsLabel}>Active Mods:</div>
          <div className={styles.activeMods}>
            {activeMods.length === 0 ? (
              <span className={styles.noMods}>No mods selected</span>
            ) : (
              activeMods.map(mod => (
                <div key={mod!.id} className={styles.activeMod} style={{ backgroundColor: mod!.color }}>
                  <span className={styles.activeModShort}>{modLabel(mod!.shortName, values)}</span>
                </div>
              ))
            )}
          </div>
          {activeMods.length > 0 && (
            <button className={styles.clearButton} onClick={handleClearAll}>
              Clear All
            </button>
          )}
        </div>

        <div className={styles.modsScroll}>
          <div className={styles.modsGrid}>
            {rankedMods.map(mod => renderCard(mod))}
          </div>

          <h3 className={styles.sectionTitle}>Unranked Mods:</h3>
          <div className={styles.modsGrid}>
            {unrankedMods.map(mod => renderCard(mod, valueControls(mod)))}
          </div>
        </div>

      </div>
    </div>
  );
}

export default ModsPanel;
