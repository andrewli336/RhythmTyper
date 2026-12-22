// The editor's create and rename dialogs, called before useEditorLayers and
// useDifficultyManagement, which open and close them
import { useState, useCallback } from 'react';
import { audioManager } from '../../core/managers/audioManager';
import { patchOpenDifficulty } from './patchOpenDifficulty';
import type { SetMapData } from '../../core/systems/editor/editorDocument';
import type { Bookmark } from '../../types/notes';

export type NameDialogKind = 'layer' | 'bookmark' | 'difficulty';
export type NameDialogMode = 'create' | 'rename';

interface NameDialog {
  kind: NameDialogKind;
  mode: NameDialogMode;
  text: string;
  // What's being renamed (the id of a layer, bookmark or difficulty)
  targetId: string | number | null | undefined;
  // A new bookmark's time (in seconds)
  time?: number;
}

type NameDialogFields = Partial<Pick<NameDialog, 'text' | 'targetId' | 'time'>>;

export function useEditorDialogs({ setMapDataWithHistory }: { setMapDataWithHistory: SetMapData }) {
  // Kept as one value, so only one dialog is ever open and nothing outlives its dialog
  const [nameDialog, setNameDialog] = useState<NameDialog | null>(null);
  const openNameDialog = useCallback((kind: NameDialogKind, mode: NameDialogMode, fields: NameDialogFields = {}) => {
    setNameDialog({ kind, mode, text: '', targetId: null, ...fields });
  }, []);
  const setNameDialogText = useCallback((text: string) => {
    setNameDialog(d => (d ? { ...d, text } : d));
  }, []);
  const closeNameDialog = useCallback(() => setNameDialog(null), []);
  const layerDialogTargetId = nameDialog?.kind === 'layer' ? nameDialog.targetId : null;
  const bookmarkDialogTargetId = nameDialog?.kind === 'bookmark' ? nameDialog.targetId : null;
  const bookmarkDialogTime = nameDialog?.kind === 'bookmark' ? nameDialog.time ?? 0 : 0;

  const handleRenameLayer = useCallback((name: string) => {
    const trimmed = (name || '').trim();
    if (!trimmed || !layerDialogTargetId) return;
    setMapDataWithHistory(patchOpenDifficulty(diff => ({
      layers: (diff.layers || []).map(l => (l.id === layerDialogTargetId ? { ...l, name: trimmed } : l))
    })));
    closeNameDialog();
  }, [layerDialogTargetId, setMapDataWithHistory, closeNameDialog]);

  const openBookmarkCreate = useCallback(() => {
    openNameDialog('bookmark', 'create', { time: audioManager.getCurrentTime() || 0 });
  }, [openNameDialog]);

  const openBookmarkRename = useCallback((bookmark: Bookmark | null | undefined) => {
    if (!bookmark) return;
    openNameDialog('bookmark', 'rename', { targetId: bookmark.id, text: bookmark.name || '' });
  }, [openNameDialog]);

  const handleCreateBookmark = useCallback((name: string) => {
    const trimmed = (name || '').trim();
    if (!trimmed) return;
    const newBookmark = { id: Date.now(), time: bookmarkDialogTime, name: trimmed };
    setMapDataWithHistory(patchOpenDifficulty(diff => ({
      bookmarks: [...(diff.bookmarks || []), newBookmark].sort((a, b) => a.time - b.time)
    })));
    closeNameDialog();
  }, [bookmarkDialogTime, setMapDataWithHistory, closeNameDialog]);

  const handleRenameBookmark = useCallback((name: string) => {
    const trimmed = (name || '').trim();
    if (!trimmed || bookmarkDialogTargetId == null) return;
    setMapDataWithHistory(patchOpenDifficulty(diff => ({
      bookmarks: (diff.bookmarks || []).map(b => (b.id === bookmarkDialogTargetId ? { ...b, name: trimmed } : b))
    })));
    closeNameDialog();
  }, [bookmarkDialogTargetId, setMapDataWithHistory, closeNameDialog]);

  const deleteBookmark = useCallback((id: Bookmark['id']) => {
    setMapDataWithHistory(patchOpenDifficulty(diff => ({ bookmarks: (diff.bookmarks || []).filter(b => b.id !== id) })));
  }, [setMapDataWithHistory]);

  return {
    nameDialog, openNameDialog, setNameDialogText, closeNameDialog,
    handleRenameLayer,
    openBookmarkCreate, openBookmarkRename,
    handleCreateBookmark, handleRenameBookmark, deleteBookmark,
  };
}

export type EditorDialogsState = ReturnType<typeof useEditorDialogs>;
