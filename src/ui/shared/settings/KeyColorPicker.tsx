import { useState, useEffect, useRef, type ChangeEvent, type ChangeEventHandler, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { hexToRgb, hexToRgba } from '../../../core/rendering/colorUtils';
import { DEFAULT_COLOR_SKIN, type ColorSkin, type SnapColors } from '../../../constants/defaultColorSkin';
import { useSkin } from '../../../hooks/useSkin';
import { SHAPE_TYPES, drawShapeWithType, addShapePathWithType } from "../../../core/rendering/skinShapes";
import { KEYBOARD_LAYOUT } from '../../../constants/uiConstants';
import { refreshColorSkin, rgbaToHex } from "../../../core/rendering/colorSkinManager";
import settingsManager from "../../../core/managers/settingsManager";
import { useSettingsCategories } from '../../../hooks/useSetting';
import { useModalDismiss } from '../../../hooks/useModalDismiss';
import { Icon } from '../Icon';
import styles from './KeyColorPicker.module.css';

// The skin stores colours as {r,g,b,a}. A value we can't parse becomes black
const hexToRgbaObject = (hex: string, alpha = 1) => ({
  ...(hexToRgb(hex) || { r: 0, g: 0, b: 0 }),
  a: alpha
});

// The one mapping between the colour skin and the form
// Opacity is folded into the colours, one note thickness covers both types, and the
// simultaneous colour is copied to its glow
const deserializeColorSkin = (skin: ColorSkin) => ({
  keyColor: rgbaToHex(skin.keyColor),
  opacity: skin.keyColor.a,
  keyBorderColor: rgbaToHex(skin.keyBorderColor),
  keyBorderThickness: skin.keyBorderThickness,
  keyPressedColor: rgbaToHex(skin.keyPressedColor),
  keyPressedOpacity: skin.keyPressedColor.a,
  keyLabelEnabled: skin.keyLabelEnabled,
  keyLabelColor: rgbaToHex(skin.keyLabelColor),
  keyLabelSize: skin.keyLabelSize,
  noteThickness: skin.approachCircleThickness ?? skin.holdNoteThickness,
  approachCircleColor: rgbaToHex(skin.approachCircleColor),
  holdNoteColor: rgbaToHex(skin.holdNoteColor),
  holdNoteActiveColor: rgbaToHex(skin.holdNoteActiveColor),
  holdNoteOpacity: skin.holdNoteOpacity ?? skin.holdNoteColor.a,
  simultaneousNotesEnabled: skin.simultaneousNotesEnabled,
  ignoreSimultaneousForHoldNotes: skin.ignoreSimultaneousForHoldNotes,
  simultaneousNoteColor: rgbaToHex(skin.simultaneousNoteColor),
  simultaneousNoteOpacity: skin.simultaneousNoteColor.a,
  snapColoringEnabled: skin.snapColoringEnabled,
  snapColors: { ...DEFAULT_COLOR_SKIN.snapColors, ...(skin.snapColors || {}) },
});

type ColorForm = ReturnType<typeof deserializeColorSkin>;

const serializeColorSkin = (form: ColorForm, base: ColorSkin): ColorSkin => ({
  ...base,
  keyColor: hexToRgbaObject(form.keyColor, form.opacity),
  keyBorderColor: hexToRgbaObject(form.keyBorderColor, 1),
  keyPressedColor: hexToRgbaObject(form.keyPressedColor, form.keyPressedOpacity),
  keyLabelColor: hexToRgbaObject(form.keyLabelColor, 1),
  keyLabelEnabled: form.keyLabelEnabled,
  keyBorderThickness: form.keyBorderThickness,
  keyLabelSize: form.keyLabelSize,
  approachCircleColor: hexToRgbaObject(form.approachCircleColor, 1),
  approachCircleThickness: form.noteThickness,
  holdNoteThickness: form.noteThickness,
  holdNoteColor: hexToRgbaObject(form.holdNoteColor, 1),
  holdNoteBorderColor: hexToRgbaObject(form.holdNoteColor, 1),
  holdNoteActiveColor: hexToRgbaObject(form.holdNoteActiveColor, 1),
  holdNoteOpacity: form.holdNoteOpacity,
  simultaneousNotesEnabled: form.simultaneousNotesEnabled,
  ignoreSimultaneousForHoldNotes: form.ignoreSimultaneousForHoldNotes,
  simultaneousNoteColor: hexToRgbaObject(form.simultaneousNoteColor, form.simultaneousNoteOpacity),
  simultaneousNoteGlowColor: hexToRgbaObject(form.simultaneousNoteColor, form.simultaneousNoteOpacity),
  snapColoringEnabled: form.snapColoringEnabled,
  snapColors: form.snapColors,
});

const PREVIEW_SIZE = 60;

interface PreviewShapeProps {
  shapeType: string;
  keyColor: string;
  opacity: number;
  keyBorderThickness: number;
  keyBorderColor: string;
  keyLabelEnabled: boolean;
  keyLabelSize: number;
  keyLabelColor: string;
  cornerRadius: number;
  keyboardSize: number;
}

const PreviewShape = ({ shapeType, keyColor, opacity, keyBorderThickness, keyBorderColor, keyLabelEnabled, keyLabelSize, keyLabelColor, cornerRadius, keyboardSize }: PreviewShapeProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const ctx = canvasRef.current!.getContext('2d')!;
    const size = PREVIEW_SIZE;
    const center = size / 2;
    ctx.clearRect(0, 0, size, size);

    const corner = shapeType === SHAPE_TYPES.ROUNDED_SQUARE ? cornerRadius : null;
    // Sized like the key would be in gameplay, then scaled down to fit the preview
    const scaleFactor = size / (KEYBOARD_LAYOUT.keySize * keyboardSize);
    const borderThickness = keyBorderThickness * scaleFactor;

    ctx.save();
    ctx.beginPath();
    addShapePathWithType(ctx, center, center, center, shapeType, false, corner);
    ctx.clip();

    ctx.fillStyle = hexToRgba(keyColor, opacity)!;
    drawShapeWithType(ctx, center, center, center, shapeType, false, true, corner);

    if (borderThickness > 0) {
      ctx.strokeStyle = keyBorderColor;
      // Double the thickness, since the clip hides the outer half
      ctx.lineWidth = borderThickness * 2;
      drawShapeWithType(ctx, center, center, center, shapeType, true, false, corner);
    }
    ctx.restore();

    if (keyLabelEnabled && keyLabelSize > 0) {
      ctx.fillStyle = keyLabelColor;
      ctx.font = `600 ${keyLabelSize * scaleFactor}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('A', center, center);
    }
  }, [shapeType, keyColor, opacity, keyBorderThickness, keyBorderColor, keyLabelEnabled, keyLabelSize, keyLabelColor, cornerRadius, keyboardSize]);

  return <canvas ref={canvasRef} width={PREVIEW_SIZE} height={PREVIEW_SIZE} />;
};

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className={styles.inputGroup}>
    <label className={styles.inputLabel}>{label}</label>
    <div className={styles.inputControls}>{children}</div>
  </div>
);

// Enter saves the value instead of submitting some form further up
const blurOnEnter = (e: KeyboardEvent<HTMLInputElement>) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLInputElement).blur();
  }
};

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'checked' | 'onChange'> & {
  label: string;
  onChange: ChangeEventHandler<HTMLInputElement>;
};

const ColorRow = ({ label, ...input }: InputProps & { value: string }) => (
  <Row label={label}>
    <input type="color" {...input} className={styles.colorInput} />
  </Row>
);

const asPercent = (v: number) => `${Math.round(v * 100)}%`;

const RangeRow = ({ label, format = asPercent, ...input }: InputProps & { value: number; format?: (v: number) => string }) => (
  <Row label={label}>
    <input type="range" min={0} max={1} step={0.1} {...input} className={styles.rangeInput} />
    <span className={styles.opacityValue}>{format(input.value)}</span>
  </Row>
);

const NumberRow = ({ label, ...input }: InputProps & { value: number }) => (
  <Row label={label}>
    <input type="number" {...input} onKeyDown={blurOnEnter} className={styles.numberInput} />
  </Row>
);

const CheckRow = ({ label, ...input }: InputProps & { checked: boolean }) => (
  <Row label={label}>
    <input type="checkbox" {...input} className={styles.checkbox} />
  </Row>
);

const SNAP_DIVISORS = [1, 2, 3, 4, 6, 8, 12, 16];

const loadForm = (): ColorForm => {
  const stored = settingsManager.get('skin.customColors');
  return deserializeColorSkin(stored ? { ...DEFAULT_COLOR_SKIN, ...stored } : DEFAULT_COLOR_SKIN);
};

interface KeyColorPickerProps {
  onClose: () => void;
}

// The form fields an input can edit by name, plus the checkboxes
type FormField = Exclude<keyof ColorForm, 'snapColors'>;
type CheckField = { [K in FormField]: ColorForm[K] extends boolean ? K : never }[FormField];

const KeyColorPicker = ({ onClose }: KeyColorPickerProps) => {
  const settings = useSettingsCategories('visual', 'keyboard');
  const { setCustomColorsSkin } = useSkin();
  const backdrop = useModalDismiss(true, onClose);
  const [form, setForm] = useState(loadForm);
  const setField = <K extends keyof ColorForm>(name: K, value: ColorForm[K]) => setForm(prev => ({ ...prev, [name]: value }));
  const { snapColors } = form;
  const setSnap = <K extends keyof SnapColors>(key: K, value: SnapColors[K]) => setField('snapColors', { ...snapColors, [key]: value });

  // `parse` turns the input's string into the stored value
  const field = <K extends FormField>(name: K, parse: (v: string) => ColorForm[K] = (v) => v as ColorForm[K]) => ({
    value: form[name],
    onChange: (e: ChangeEvent<HTMLInputElement>) => setField(name, parse(e.target.value)),
  });
  const check = (name: CheckField) => ({
    checked: form[name],
    onChange: (e: ChangeEvent<HTMLInputElement>) => setField(name, e.target.checked),
  });

  useEffect(() => {
    // Merge it over the stored skin so anything you didn't edit is kept
    const base = { ...DEFAULT_COLOR_SKIN, ...(settingsManager.get('skin.customColors') || {}) };
    const skin = serializeColorSkin(form, base);
    settingsManager.set('skin.customColors', skin);
    refreshColorSkin();
    setCustomColorsSkin(skin);
    // setCustomColorsSkin isn't listed, because SkinProvider makes a new one every render
    // Calling it re-renders the provider, so listing it would loop forever
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);

  const handleResetToDefaults = () => {
    setForm(deserializeColorSkin(DEFAULT_COLOR_SKIN));
    settingsManager.set('skin.customColors', { ...DEFAULT_COLOR_SKIN });
  };

  return (
    <>
      <div className={styles.overlay} {...backdrop} />

      <div className={styles.modal}>
        <div className={styles.header}>
          <h3 className={styles.title}>Custom skin</h3>
          <button className={styles.closeButton} onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>

        <div className={styles.content}>
          <div className={styles.settingsGrid}>
            <div className={styles.section}>
              <h4 className={styles.sectionTitle}>Key settings</h4>
              <ColorRow label="Key color:" {...field('keyColor')} />
              <RangeRow label="Key opacity:" {...field('opacity', parseFloat)} />
              <ColorRow label="Border color:" {...field('keyBorderColor')} />
              <NumberRow label="Border thickness:" min="0" max="10" {...field('keyBorderThickness', parseInt)} />
              <ColorRow label="Pressed key color:" {...field('keyPressedColor')} />
              <RangeRow label="Pressed key opacity:" {...field('keyPressedOpacity', parseFloat)}
                format={(v) => (v === 0 ? 'Disabled' : asPercent(v))} />
            </div>

            <div className={styles.section}>
              <h4 className={styles.sectionTitle}>Label settings</h4>
              <CheckRow label="Show labels:" {...check('keyLabelEnabled')} />
              <ColorRow label="Label color:" {...field('keyLabelColor')} disabled={!form.keyLabelEnabled} />
              <NumberRow label="Label size:" min="0" max="50" {...field('keyLabelSize', parseInt)} disabled={!form.keyLabelEnabled} />
            </div>

            <div className={styles.section}>
              <h4 className={styles.sectionTitle}>Game elements</h4>
              <NumberRow label="Note thickness:" min="1" max="20" {...field('noteThickness', parseInt)} />
              <ColorRow label="Approach circle:" {...field('approachCircleColor')} disabled={form.snapColoringEnabled} />
              <ColorRow label="Hold note fill:" {...field('holdNoteColor')} />
              <ColorRow label="Hold note active:" {...field('holdNoteActiveColor')} />
              <RangeRow label="Hold fill opacity:" {...field('holdNoteOpacity', parseFloat)} />
            </div>

            <div className={styles.section}>
              <h4 className={styles.sectionTitle}>Extra note coloring</h4>
              <CheckRow label="Show simultaneous notes:" {...check('simultaneousNotesEnabled')} />
              {form.simultaneousNotesEnabled && (
                <>
                  <CheckRow label="Ignore simultaneous for hold notes:" {...check('ignoreSimultaneousForHoldNotes')} />
                  <ColorRow label="Simultaneous notes color:" {...field('simultaneousNoteColor')} />
                  <RangeRow label="Simultaneous note opacity:" {...field('simultaneousNoteOpacity', parseFloat)} />
                </>
              )}

              <CheckRow label="Enable snap coloring:" {...check('snapColoringEnabled')} />
              {form.snapColoringEnabled && (
                <>
                  <Row label="Snap mode:">
                    <select
                      value={snapColors.relativeSnapMode ?? DEFAULT_COLOR_SKIN.snapColors.relativeSnapMode}
                      onChange={(e) => setSnap('relativeSnapMode', e.target.value as SnapColors['relativeSnapMode'])}
                      className={styles.select}
                    >
                      <option value="nearest">Nearest</option>
                      <option value="forward">Forward</option>
                      <option value="global">Global</option>
                    </select>
                  </Row>
                  {SNAP_DIVISORS.map((d) => (
                    <ColorRow key={d} label={`1/${d}:`} value={snapColors[d]}
                      onChange={(e) => setSnap(d, e.target.value)} />
                  ))}
                  <CheckRow label="Enable hold note snap coloring:"
                    checked={snapColors.holdNoteSnapColoringEnabled ?? true}
                    onChange={(e) => setSnap('holdNoteSnapColoringEnabled', e.target.checked)} />
                </>
              )}
            </div>
          </div>

          <div className={styles.preview}>
            <div className={styles.previewLabel}>Preview:</div>
            <PreviewShape
              {...form}
              shapeType={settings.visual.shapeType}
              cornerRadius={settings.visual.cornerRadius}
              keyboardSize={settings.keyboard.size}
            />
          </div>

          <div className={styles.resetSection}>
            <button className={styles.resetButton} onClick={handleResetToDefaults}>
              Reset All to Defaults
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

export default KeyColorPicker;