import { generateRTMFilename, generateRTMFilenameWithId } from "../../../lib/utils/idGenerator";
import { s } from '../../uiScaling';
import { getMapRTMFromStorage } from "../../../core/systems/maps/mapDownload";
import { downloadFile } from "../../../lib/utils/downloadFile";
import { isOnlineStatus } from "../../../constants/mapStatus";
import type { ReactNode } from 'react';
import type { NavigationParams } from '../../../core/navigation/navigationStack';
import type { SelectionContextMenu } from '../../../hooks/selection/usePointerInput';
import type { ListEntry } from '../../../hooks/selection/useMapSorting';

interface MenuButtonProps {
  onClick: () => void;
  color: string;
  hover?: string;
  text?: string;
  last?: boolean;
  children: ReactNode;
}

// A full-width menu action in its own colour, which gets darker on hover
const MenuButton = ({ onClick, color, hover = color, text = 'var(--text-primary)', last, children }: MenuButtonProps) => (
  <button
    onClick={onClick}
    style={{
      width: '100%',
      padding: `${s(8)}px ${s(12)}px`,
      backgroundColor: color,
      color: text,
      border: 'none',
      borderRadius: s(4),
      cursor: 'pointer',
      fontSize: s(14),
      fontWeight: '500',
      marginBottom: last ? undefined : s(8),
    }}
    onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = hover; }}
    onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = color; }}
  >
    {children}
  </button>
);

interface MapContextMenuProps {
  contextMenu: SelectionContextMenu | null;
  scrollOffset: number;
  onClose: () => void;
  onDeleteMap: () => void;
  onOpenInEditor: (editorData: NavigationParams) => void;
  onOpenCollections: (map: ListEntry) => void;
}

// The menu's map is a list row, which doesn't have a mapperId or version
const MapContextMenu = ({ contextMenu, scrollOffset, onClose, onDeleteMap, onOpenInEditor, onOpenCollections }: MapContextMenuProps) => {
  if (!contextMenu) return null;

  const handleOpenMapPage = () => {
    if (contextMenu.map.mapsetId) {
      const baseUrl = window.location.origin;
      window.open(`${baseUrl}/map/${contextMenu.map.mapsetId}`, '_blank');
      onClose();
    }
  };

  const handleDownloadRTM = async () => {
    if (!contextMenu.map.mapsetId) return;

    try {
      const blob = await getMapRTMFromStorage(contextMenu.map.mapsetId);

      if (blob) {
        // Every status except local came from the server, so it has a mapset id
        const isOnline = isOnlineStatus(contextMenu.map.status);
        const songName = contextMenu.map.songName || 'Untitled';
        const filename = isOnline
          ? generateRTMFilenameWithId(contextMenu.map.mapsetId, songName)
          : generateRTMFilename(songName);

        downloadFile(blob, filename);

        onClose();
      } else {
        alert('RTM file not found in local storage');
      }
    } catch (error) {
      console.error(error);
      alert('Failed to download RTM file');
    }
  };

  const handleOpenInEditor = () => {
    if (!contextMenu.map.mapsetId) return;

    // The editor loads the map from local storage on its own
    onOpenInEditor({
      editMode: true,
      fromStorage: true,
      mapsetId: contextMenu.map.mapsetId,
      diffId: contextMenu.diffId || null,
    });
    onClose();
  };

  return (
    <div
      style={{
        position: 'fixed',
        left: contextMenu.x,
        top: contextMenu.y - (scrollOffset - contextMenu.scrollOffset),
        backgroundColor: 'var(--bg-secondary)',
        border: '1px solid var(--border-primary)',
        borderRadius: s(4),
        padding: s(8),
        boxShadow: '0 4px 8px rgba(0, 0, 0, 0.3)',
        zIndex: 9999,
        minWidth: s(200)
      }}
    >
      <div style={{
        color: 'var(--text-primary)',
        marginBottom: s(8),
        fontSize: s(14),
        fontWeight: 'bold'
      }}>
        {contextMenu.map.songName}
      </div>
      <div style={{
        color: 'var(--text-muted)',
        marginBottom: s(12),
        fontSize: s(12)
      }}>
        {contextMenu.map.artistName}
      </div>

      <MenuButton onClick={handleOpenMapPage} color="var(--accent-primary)" hover="var(--accent-primary-hover)">
        Open Map Page
      </MenuButton>
      <MenuButton onClick={handleOpenInEditor} color="#eab308" hover="#ca8a04" text="#fff">
        Open in Editor
      </MenuButton>
      <MenuButton
        onClick={() => { onOpenCollections(contextMenu.map); onClose(); }}
        color="#a855f7" hover="#9333ea" text="#fff"
      >
        Collections
      </MenuButton>
      <MenuButton onClick={handleDownloadRTM} color="#10b981" hover="#059669">
        Download RTM
      </MenuButton>
      <MenuButton onClick={onDeleteMap} color="var(--status-error)" last>
        Delete
      </MenuButton>
    </div>
  );
};

export default MapContextMenu;
