// The dialog for naming a new difficulty, layer or bookmark, or renaming one
import { EditorDialog } from './EditorDialog';
import { DIALOG_INPUT_STYLE } from './dialogStyles';
import type { SettingsCategories } from '../../../hooks/useSetting';
import type { NameDialogMode } from '../../../hooks/editor/useEditorDialogs';

interface NameEntryDialogProps {
  isOpen: boolean;
  mode: NameDialogMode;
  inputText: string;
  setInputText: (text: string) => void;
  onClose: () => void;
  onCreate: (name: string) => void;
  onRename: (name: string) => void;
  settings: SettingsCategories<'keybinds'>;
  createTitle: string;
  renameTitle: string;
  placeholder: string;
}

export function NameEntryDialog({
  isOpen, mode, createTitle, renameTitle, placeholder,
  inputText, setInputText, onClose, onCreate, onRename, settings
}: NameEntryDialogProps) {
  if (!isOpen) return null;

  const handleClose = () => { onClose(); setInputText(''); };

  const handleSubmit = () => {
    if (!inputText.trim()) return;
    if (mode === 'create') onCreate(inputText);
    else onRename(inputText);
  };

  return (
    <EditorDialog
      title={mode === 'create' ? createTitle : renameTitle}
      onClose={handleClose}
      onConfirm={handleSubmit}
      confirmLabel={mode === 'create' ? 'Create' : 'Rename'}
      confirmDisabled={!inputText.trim()}
      escapeKey={settings.keybinds.escape}
    >
      <input
        type="text"
        value={inputText}
        onChange={(e) => setInputText(e.target.value)}
        placeholder={placeholder}
        autoFocus
        onFocus={(e) => e.target.select()}
        style={DIALOG_INPUT_STYLE}
      />
    </EditorDialog>
  );
}
