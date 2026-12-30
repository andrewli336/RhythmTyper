import { useState, useEffect, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import collectionsManager, { type Collection } from '../../../core/managers/collectionsManager';
import settingsManager from '../../../core/managers/settingsManager';
import { useSetting } from '../../../hooks/useSetting';
import { Icon } from '../../shared/Icon';
import styles from './CollectionsPanel.module.css';

interface CollectionsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  map: { mapsetId: string; songName?: string; artistName?: string } | null | undefined;
}

function CollectionsPanel({ isOpen, onClose, map }: CollectionsPanelProps) {
  const [collections, setCollections] = useState<Collection[]>(collectionsManager.getCollections());
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const uiScale = useSetting('ui.scale') || 1.0;
  const createInputRef = useRef<HTMLInputElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const unsubscribe = collectionsManager.subscribe((updated) => {
      setCollections([...updated]);
    });
    setCollections([...collectionsManager.getCollections()]);
    return unsubscribe;
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const escapeKey = settingsManager.get('keybinds.escape');
      // A name being typed keeps its keys, since the input
      // handles Escape and the escape keybind may be printable
      const typing = e.target instanceof HTMLInputElement && e.target.type !== 'checkbox';
      if (e.key === escapeKey && !typing) {
        e.preventDefault();
        onClose();
      }
      // Stop every key from reaching the canvas
      e.stopPropagation();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (creating && createInputRef.current) {
      createInputRef.current.focus();
    }
  }, [creating]);

  useEffect(() => {
    if (renamingId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [renamingId]);

  if (!isOpen || !map) return null;

  const mapsetId = map.mapsetId;

  const handleToggle = (collectionId: string) => {
    if (collectionsManager.hasMap(collectionId, mapsetId)) {
      collectionsManager.removeMap(collectionId, mapsetId);
    } else {
      collectionsManager.addMap(collectionId, mapsetId);
    }
  };

  const handleCreate = () => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    collectionsManager.createCollection(trimmed);
    setNewName('');
    setCreating(false);
  };

  const handleCreateKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleCreate();
    if (e.key === 'Escape') {
      e.preventDefault();
      setCreating(false);
      setNewName('');
    }
  };

  const handleRename = (id: string) => {
    const trimmed = renameValue.trim();
    if (!trimmed) return;
    collectionsManager.renameCollection(id, trimmed);
    setRenamingId(null);
    setRenameValue('');
  };

  const handleRenameKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>, id: string) => {
    if (e.key === 'Enter') handleRename(id);
    if (e.key === 'Escape') {
      e.preventDefault();
      setRenamingId(null);
      setRenameValue('');
    }
  };

  const startRename = (collection: Collection) => {
    setRenamingId(collection.id);
    setRenameValue(collection.name);
  };

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.panel} onClick={(e) => e.stopPropagation()} style={{ '--ui-scale': uiScale } as CSSProperties}>
        <div className={styles.header}>
          <h2 className={styles.title}>Manage Collections</h2>
          <button className={styles.closeButton} onClick={onClose}><Icon name="close" /></button>
        </div>

        <div className={styles.mapName}>
          {map.songName} - {map.artistName}
        </div>

        <div className={styles.collectionList}>
          {collections.length === 0 ? (
            <div className={styles.emptyMessage}>No collections yet</div>
          ) : (
            collections.map(collection => (
              <div key={collection.id} className={styles.collectionRow}>
                <label className={styles.checkboxHit}>
                  <input
                    type="checkbox"
                    className={styles.checkbox}
                    checked={collectionsManager.hasMap(collection.id, mapsetId)}
                    onChange={() => handleToggle(collection.id)}
                  />
                </label>
                {renamingId === collection.id ? (
                  <input
                    ref={renameInputRef}
                    className={styles.renameInput}
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyUp={(e) => handleRenameKeyDown(e, collection.id)}
                    onBlur={() => handleRename(collection.id)}
                  />
                ) : (
                  <>
                    <span className={styles.collectionName}>{collection.name}</span>
                    <span className={styles.collectionCount}>{collection.mapsetIds.length}</span>
                    <div className={styles.rowActions}>
                      <button
                        className={styles.actionButton}
                        onClick={() => startRename(collection)}
                      >
                        <Icon name="pencil" size={16} />
                      </button>
                      <button
                        className={`${styles.actionButton} ${styles.deleteButton}`}
                        onClick={() => collectionsManager.deleteCollection(collection.id)}
                      >
                        <Icon name="close" size={16} />
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))
          )}
        </div>

        <div className={styles.createSection}>
          {creating ? (
            <div className={styles.createForm}>
              <input
                ref={createInputRef}
                className={styles.createInput}
                placeholder="Collection name..."
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyUp={handleCreateKeyDown}
              />
              <button className={styles.confirmButton} onClick={handleCreate}>Create</button>
              <button className={styles.cancelButton} onClick={() => { setCreating(false); setNewName(''); }}>Cancel</button>
            </div>
          ) : (
            <button className={styles.createButton} onClick={() => setCreating(true)}>
              + New Collection
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default CollectionsPanel;
