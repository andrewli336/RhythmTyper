// Edits one metadata field, the input changing with the field's type
import { UI_FONT } from '../../../constants/fonts';
import { COLORS } from '../../../constants/uiConstants';
import { EditorDialog } from './EditorDialog';
import { DIALOG_INPUT_STYLE } from './dialogStyles';
import type { KeyboardEvent } from 'react';
import type { SettingsCategories } from '../../../hooks/useSetting';

type FieldKeyDown = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void;

interface MetadataInputDialogProps {
  field: string | null | false;
  inputValue: string;
  setInputValue: (value: string) => void;
  onClose: (save: boolean) => void;
  onKeyDown: FieldKeyDown;
  settings: SettingsCategories<'keybinds'>;
}

// field is null to hide the dialog
// onClose gets true to save, or false to cancel
export function MetadataInputDialog({ field, inputValue, setInputValue, onClose, onKeyDown, settings }: MetadataInputDialogProps) {
  if (!field) return null;

  const TITLES: Record<string, string> = {
    title: 'Song title', artist: 'Artist name', tags: 'Tags', 'video-offset': 'Video offset (ms)',
    bpm: 'BPM', offset: 'Offset (ms)', description: 'Description', patchNotes: 'Patch notes',
    'time-sig-numerator': 'Time signature numerator', 'time-sig-denominator': 'Time signature denominator',
    'seek-time': 'Seek to time', 'custom-snap': 'Custom snap divisor',
  };
  const PLACEHOLDERS: Record<string, string> = {
    title: 'Enter song title', artist: 'Enter artist name', tags: 'Enter tags separated by spaces',
    'video-offset': 'Enter offset in milliseconds (negative = video starts early)',
    bpm: 'Enter BPM', offset: 'Enter offset in milliseconds',
    description: 'Enter map description (optional)', patchNotes: 'Describe what changed in this version',
    'time-sig-numerator': 'Enter beats per measure',
    'time-sig-denominator': 'Enter note value',
    'seek-time': 'Enter time (M:SS:XXX or M:SS)', 'custom-snap': 'Enter divisor number',
  };

  const isTextarea = field === 'description' || field === 'tags' || field === 'patchNotes';
  const isNumber = ['video-offset', 'bpm', 'offset', 'time-sig-numerator', 'time-sig-denominator', 'custom-snap'].includes(field);

  // Only the textarea needs its own keys, so Shift+Enter can add a new line
  // Stop propagation so the editor's shortcuts don't fire while you type
  const submitOnKeys: FieldKeyDown = (e) => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onClose(true); }
    else if (e.key === settings.keybinds.escape) { e.preventDefault(); onClose(false); }
  };

  const title = (field === 'seek-time' || field === 'custom-snap') ? TITLES[field] : `Edit ${TITLES[field] || 'value'}`;

  return (
    <EditorDialog
      title={title}
      onClose={() => onClose(false)}
      onConfirm={() => onClose(true)}
      confirmLabel="Save"
    >
      {isTextarea ? (
        <textarea
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          placeholder={PLACEHOLDERS[field]}
          autoFocus
          onFocus={(e) => e.target.select()}
          style={{
            width: '100%', padding: '8px 12px', fontSize: '14px', border: '1px solid #ccc',
            borderRadius: '4px', outline: 'none', fontFamily: UI_FONT, resize: 'vertical',
            minHeight: '80px', maxHeight: '200px', marginBottom: '16px',
            background: COLORS.background, color: COLORS.text,
          }}
          onKeyDown={submitOnKeys}
        />
      ) : isNumber ? (
        <input
          type="number"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          placeholder={PLACEHOLDERS[field]}
          step={field === 'bpm' ? '0.1' : '1'}
          min={(field === 'time-sig-numerator' || field === 'time-sig-denominator' || field === 'custom-snap') ? '1' : undefined}
          autoFocus
          onFocus={(e) => e.target.select()}
          style={DIALOG_INPUT_STYLE}
          onKeyDown={onKeyDown}
        />
      ) : (
        <input
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          placeholder={PLACEHOLDERS[field]}
          autoFocus
          onFocus={(e) => e.target.select()}
          style={DIALOG_INPUT_STYLE}
          onKeyDown={onKeyDown}
        />
      )}
    </EditorDialog>
  );
}
