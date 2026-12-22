// The DOM drawn over the editor canvas: the Test button and the editor's dialogs
import { UI_FONT } from '../../../constants/fonts';
import { TypingSectionDialog } from './TypingSectionDialog';
import { NameEntryDialog } from './NameEntryDialog';
import { MetadataInputDialog } from './MetadataInputDialog';
import { withText } from '../../../core/systems/editor/compose/typingDraft';
import { formatTime } from '../../../lib/utils/ui/formatTime';
import type { EditorAudioState } from '../../../core/systems/editor/editorDocument';
import type { SettingsCategories } from '../../../hooks/useSetting';
import type { ComposeState } from '../../../hooks/editor/useComposeState';
import type { DifficultyManagement } from '../../../hooks/editor/useDifficultyManagement';
import type { EditorDialogsState, NameDialogKind } from '../../../hooks/editor/useEditorDialogs';
import type { EditorLayers } from '../../../hooks/editor/useEditorLayers';
import type { HtmlInputDialog } from '../../../hooks/editor/useHtmlInputDialog';

interface EditorTestButtonProps {
  audioState: Pick<EditorAudioState, 'duration'>;
  onTestGameplay: () => void;
}

interface EditorDialogsProps {
  composeState: Pick<ComposeState, 'typingDraft' | 'setTypingDraft'>;
  onCreateTypingSection: () => void;
  difficulty: Pick<DifficultyManagement, 'createDifficulty' | 'renameDifficulty'>;
  dialogs: Pick<EditorDialogsState,
    'nameDialog' | 'setNameDialogText' | 'closeNameDialog' | 'handleRenameLayer' | 'handleCreateBookmark' | 'handleRenameBookmark'>;
  layers: Pick<EditorLayers, 'handleCreateLayer'>;
  htmlInput: Pick<HtmlInputDialog, 'htmlInputField' | 'htmlInputValue' | 'setHtmlInputValue' | 'closeHtmlInput' | 'handleHtmlInputKeyDown'>;
  settings: SettingsCategories<'keybinds'>;
}

export function EditorTestButton({ audioState, onTestGameplay }: EditorTestButtonProps) {
  if (!(audioState.duration > 0)) return null;
  return (
    <button
      style={{
        position: 'absolute',
        right: '5px',
        bottom: '10px',
        width: '120px',
        height: '50px',
        backgroundColor: 'var(--bg-secondary)',
        color: 'var(--text-secondary)',
        border: '1px solid var(--border-primary)',
        borderRadius: '8px',
        fontSize: '18px',
        fontFamily: UI_FONT,
        cursor: 'pointer',
        userSelect: 'none'
      }}
      onMouseEnter={(e) => {
        (e.target as HTMLButtonElement).style.backgroundColor = 'var(--bg-panel-hover)';
        (e.target as HTMLButtonElement).style.borderColor = 'var(--accent-primary)';
      }}
      onMouseLeave={(e) => {
        (e.target as HTMLButtonElement).style.backgroundColor = 'var(--bg-secondary)';
        (e.target as HTMLButtonElement).style.borderColor = 'var(--border-primary)';
      }}
      onClick={onTestGameplay}
    >
      Test
    </button>
  );
}

export function EditorDialogs({
  composeState, onCreateTypingSection,
  difficulty, dialogs, layers, htmlInput, settings,
}: EditorDialogsProps) {
  const { typingDraft, setTypingDraft } = composeState;
  const { createDifficulty, renameDifficulty } = difficulty;
  const {
    nameDialog, setNameDialogText, closeNameDialog,
    handleRenameLayer, handleCreateBookmark, handleRenameBookmark,
  } = dialogs;
  const { handleCreateLayer } = layers;
  const {
    htmlInputField, htmlInputValue, setHtmlInputValue, closeHtmlInput, handleHtmlInputKeyDown,
  } = htmlInput;

  // Props every name dialog shares
  // Each dialog renders only when it's the open one
  const nameProps = (kind: NameDialogKind) => ({
    isOpen: nameDialog?.kind === kind,
    mode: nameDialog?.mode ?? 'create',
    inputText: nameDialog?.text ?? '',
    setInputText: setNameDialogText,
    onClose: closeNameDialog,
    settings,
  });

  return (
    <>
      <TypingSectionDialog
        draft={typingDraft}
        setText={(text) => setTypingDraft(d => withText(d, text))}
        onClose={() => setTypingDraft(null)}
        onCreate={onCreateTypingSection}
        settings={settings}
      />

      <NameEntryDialog
        {...nameProps('difficulty')} onCreate={createDifficulty} onRename={renameDifficulty}
        createTitle="Create new difficulty" renameTitle="Rename difficulty" placeholder="Enter difficulty name"
      />
      <NameEntryDialog
        {...nameProps('layer')} onCreate={handleCreateLayer} onRename={handleRenameLayer}
        createTitle="New layer" renameTitle="Rename layer" placeholder="Enter layer name"
      />
      <NameEntryDialog
        {...nameProps('bookmark')} onCreate={handleCreateBookmark} onRename={handleRenameBookmark}
        createTitle={`New bookmark (${formatTime(Math.max(0, nameDialog?.time || 0), { ms: true, msSeparator: '.' })})`}
        renameTitle="Rename bookmark" placeholder="Enter bookmark name"
      />

      <MetadataInputDialog
        field={htmlInputField}
        inputValue={htmlInputValue}
        setInputValue={setHtmlInputValue}
        onClose={closeHtmlInput}
        onKeyDown={handleHtmlInputKeyDown}
        settings={settings}
      />
    </>
  );
}
