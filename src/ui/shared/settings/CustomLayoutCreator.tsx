import { useState, useEffect, useRef, type Dispatch, type KeyboardEvent, type RefObject, type SetStateAction } from 'react';
import type { LayoutEditData } from '../../../hooks/settings/useKeyboardCustomization';
import { createLayoutFromKeys, saveCustomLayout, loadCustomLayouts } from '../../../core/systems/keyboard/keyboardLayouts';
import { Icon } from '../Icon';
import { useModalDismiss } from '../../../hooks/useModalDismiss';
import styles from './CustomLayoutCreator.module.css';

// Counts characters, not UTF-16 units, the same way createLayoutFromKeys counts them
const charCount = (s: string) => Array.from(s).length;
const hasDuplicateChars = (s: string) => {
  const list = Array.from(s.toLowerCase());
  return new Set(list).size !== list.length;
};

// One row of characters to type, with its count and a tick or a cross
interface KeysFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
  placeholder: string;
  length: number;
  duplicates: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
}

function KeysField({ label, value, onChange, onKeyDown, placeholder, length, duplicates, inputRef }: KeysFieldProps) {
  const count = charCount(value);
  const complete = count === length && !duplicates;
  return (
    <div className={styles.inputGroup}>
      <label className={styles.inputLabel}>{label}</label>
      <input
        ref={inputRef}
        type="text"
        className={styles.keysInput}
        value={value}
        onChange={(e) => {
          e.stopPropagation();
          if (charCount(e.target.value) <= length) onChange(e.target.value);
        }}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
      />
      <div className={styles.charCountRow}>
        <span className={styles.charCount}>{count} / {length} characters</span>
        {count > 0 && (
          <span className={`${styles.checkmark} ${complete ? styles.valid : duplicates ? styles.invalid : ''}`}>
            {complete ? <Icon name="check" size={16} /> : duplicates ? <Icon name="close" size={16} /> : ''}
          </span>
        )}
      </div>
    </div>
  );
}

// 30 input and 30 display characters in QWERTY order, plus an optional number row (40K and 41K)
interface CustomLayoutCreatorProps {
  onClose: () => void;
  onLayoutCreated: (layoutId: string) => void;
  editingLayout: LayoutEditData | null;
}

const CustomLayoutCreator = ({ onClose, onLayoutCreated, editingLayout }: CustomLayoutCreatorProps) => {
  const backdrop = useModalDismiss(true, onClose);
  const [layoutName, setLayoutName] = useState(editingLayout?.name || '');
  const [keysInput, setKeysInput] = useState(editingLayout?.inputKeys || '');
  const [displayKeysInput, setDisplayKeysInput] = useState(editingLayout?.displayKeys || '');
  const [numberRowEnabled, setNumberRowEnabled] = useState(!!editingLayout?.numberKeys);
  const [numberKeysInput, setNumberKeysInput] = useState(editingLayout?.numberKeys || '');
  const [numberDisplayInput, setNumberDisplayInput] = useState(editingLayout?.numberDisplayKeys || '');
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const isEditing = !!editingLayout;

  useEffect(() => {
    setLayoutName(editingLayout?.name || '');
    setKeysInput(editingLayout?.inputKeys || '');
    setDisplayKeysInput(editingLayout?.displayKeys || '');
    setNumberRowEnabled(!!editingLayout?.numberKeys);
    setNumberKeysInput(editingLayout?.numberKeys || '');
    setNumberDisplayInput(editingLayout?.numberDisplayKeys || '');
    setError('');

    setTimeout(() => {
      inputRef.current?.focus();
    }, 100);
  }, [editingLayout]); // Runs on open (when the host mounts it) and on a new layout, never on a bare host re-render

  // Duplicates are checked across the 30 keys and the number row together
  const allInput = keysInput + (numberRowEnabled ? numberKeysInput : '');
  const duplicates = hasDuplicateChars(allInput);

  const numberRowValid = !numberRowEnabled
    || (charCount(numberKeysInput) === 10 && charCount(numberDisplayInput) === 10);
  const isInputValid = charCount(keysInput) === 30 && charCount(displayKeysInput) === 30
    && numberRowValid && !duplicates;

  const change = (setter: Dispatch<SetStateAction<string>>) => (value: string) => { setter(value); setError(''); };

  const handleSave = () => {
    if (!layoutName.trim()) {
      setError('Please enter a layout name');
      return;
    }
    if (charCount(keysInput) !== 30) {
      setError('Please enter exactly 30 input characters');
      return;
    }
    if (charCount(displayKeysInput) !== 30) {
      setError('Please enter exactly 30 display characters');
      return;
    }
    if (numberRowEnabled && (charCount(numberKeysInput) !== 10 || charCount(numberDisplayInput) !== 10)) {
      setError('Please enter exactly 10 number row input and display characters');
      return;
    }

    const numberKeys = numberRowEnabled ? numberKeysInput : null;
    const numberDisplayKeys = numberRowEnabled ? numberDisplayInput : null;
    if (!createLayoutFromKeys(keysInput, displayKeysInput, numberKeys, numberDisplayKeys)) {
      setError('Invalid layout. Please check for duplicate input characters.');
      return;
    }

    const existingLayouts = loadCustomLayouts();
    const layoutId = isEditing ? editingLayout!.id : `custom_${layoutName.toLowerCase().replace(/\s+/g, '_')}`;

    if (!isEditing || editingLayout!.id !== layoutId) {
      if (existingLayouts[layoutId]) {
        setError('A layout with this name already exists');
        return;
      }
    }

    const success = saveCustomLayout(layoutId, layoutName.trim(), keysInput, displayKeysInput,
      numberKeys, numberDisplayKeys);

    if (success) {
      onLayoutCreated(layoutId);
      onClose();
    } else {
      setError('Failed to save layout. Please try again.');
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // Stops editor and gameplay shortcuts from firing
    e.stopPropagation();

    if (e.key === 'Enter' && isInputValid && layoutName.trim()) {
      handleSave();
    }
  };

  return (
    <div className={styles.overlay} {...backdrop}>
      <div className={styles.container} onClick={(e) => e.stopPropagation()}>
        <h3 className={styles.title}>{isEditing ? 'Edit custom keyboard layout' : 'Create custom keyboard layout'}</h3>

        <p className={styles.instructions}>
          Enter 30 input characters and 30 display characters in QWERTY order
        </p>

        <div className={styles.inputGroup}>
          <label className={styles.inputLabel}>Layout name</label>
          <input
            type="text"
            className={styles.nameInput}
            value={layoutName}
            onChange={(e) => {
              e.stopPropagation();
              setLayoutName(e.target.value);
            }}
            onKeyDown={handleKeyDown}
            placeholder="My Custom Layout"
            maxLength={50}
          />
        </div>

        <KeysField
          label="Input characters"
          value={keysInput}
          onChange={change(setKeysInput)}
          onKeyDown={handleKeyDown}
          placeholder="qwertyuiopasdfghjkl;zxcvbnm,./"
          length={30}
          duplicates={hasDuplicateChars(keysInput)}
          inputRef={inputRef}
        />

        <KeysField
          label="Display characters"
          value={displayKeysInput}
          onChange={change(setDisplayKeysInput)}
          onKeyDown={handleKeyDown}
          placeholder="QWERTYUIOPASDFGHJKL;ZXCVBNM,./"
          length={30}
          duplicates={false}
        />

        <label className={styles.checkboxRow}>
          <input
            type="checkbox"
            checked={numberRowEnabled}
            onChange={(e) => { setNumberRowEnabled(e.target.checked); setError(''); }}
          />
          <span>Custom number row</span>
        </label>

        {numberRowEnabled && (
          <>
            <KeysField
              label="Number row input characters"
              value={numberKeysInput}
              onChange={change(setNumberKeysInput)}
              onKeyDown={handleKeyDown}
              placeholder="1234567890"
              length={10}
              duplicates={duplicates && charCount(numberKeysInput) > 0}
            />
            <KeysField
              label="Number row display characters"
              value={numberDisplayInput}
              onChange={change(setNumberDisplayInput)}
              onKeyDown={handleKeyDown}
              placeholder="1234567890"
              length={10}
              duplicates={false}
            />
          </>
        )}

        {error && <div className={styles.error}>{error}</div>}

        <div className={styles.buttons}>
          <button className={styles.cancelButton} onClick={onClose}>Cancel</button>
          <button
            className={styles.saveButton}
            onClick={handleSave}
            disabled={!layoutName.trim() || !isInputValid}
          >
            {isEditing ? 'Update Layout' : 'Save Layout'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default CustomLayoutCreator;
