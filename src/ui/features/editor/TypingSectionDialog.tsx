// Creates or edits a typing section, starting from the compose tab's typing draft
import { EditorDialog } from './EditorDialog';
import { DIALOG_INPUT_STYLE } from './dialogStyles';
import { isTypingDialogOpen } from '../../../core/systems/editor/compose/typingDraft';
import type { ChangeEvent } from 'react';
import type { TypingDraft } from '../../../core/systems/editor/compose/typingDraft';
import type { SettingsCategories } from '../../../hooks/useSetting';

interface TypingSectionDialogProps {
  draft: TypingDraft;
  setText: (text: string) => void;
  onClose: () => void;
  onCreate: () => void;
  settings: SettingsCategories<'keybinds'>;
}

// The draft while the dialog's open
type OpenTypingDraft = Extract<TypingDraft, { step: 'naming' | 'editing' }>;

export function TypingSectionDialog({ draft: anyDraft, setText, onClose, onCreate, settings }: TypingSectionDialogProps) {
  if (!isTypingDialogOpen(anyDraft)) return null;
  const draft = anyDraft as OpenTypingDraft;
  const editing = draft.step === 'editing';
  const [start, end] = editing ? [draft.section.startTime, draft.section.endTime] : [draft.start, draft.end];

  const handleTextChange = (e: ChangeEvent<HTMLInputElement>) => {
    // Only printable ASCII (32-126), and at most 1000 characters
    const filtered = e.target.value.split('').filter(c => {
      const code = c.charCodeAt(0);
      return code >= 32 && code <= 126;
    }).join('').slice(0, 1000);
    setText(filtered);
  };

  const subtitle = `Time range: ${start?.toFixed(2)}s - ${end?.toFixed(2)}s`;

  return (
    <EditorDialog
      title={editing ? 'Edit typing section text' : 'Enter typing section text'}
      subtitle={subtitle}
      onClose={onClose}
      onConfirm={onCreate}
      confirmLabel={editing ? 'Update section' : 'Create section'}
      confirmDisabled={!draft.text}
      escapeKey={settings.keybinds.escape}
    >
      <input
        type="text"
        value={draft.text}
        onChange={handleTextChange}
        placeholder="Enter the text to be typed"
        autoFocus
        style={DIALOG_INPUT_STYLE}
      />
    </EditorDialog>
  );
}
