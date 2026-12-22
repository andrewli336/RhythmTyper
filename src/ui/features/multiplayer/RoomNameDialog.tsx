import { useState } from 'react';
import { multiplayerService } from '../../../core/services/multiplayerService';
import { useEscapeToClose } from '../../../hooks/useModalDismiss';

interface RoomNameDialogProps {
  initialName: string;
  onClose: () => void;
}

// Mounted only while open, so the draft starts from the room's current name
export default function RoomNameDialog({ initialName, onClose }: RoomNameDialogProps) {
  const [roomNameInput, setRoomNameInput] = useState(initialName);
  useEscapeToClose(true, onClose);

  const save = () => { multiplayerService.setRoomName(roomNameInput).catch(error => console.warn(error)); onClose(); };

  return (
    // Stops events so they don't reach the canvas buttons underneath, where Save would
    // hit Close Room
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 999 }}
      onClick={e => e.stopPropagation()}
      onMouseMove={e => e.stopPropagation()}
      onContextMenu={e => e.stopPropagation()}
    >
    <div style={{
      position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
      background: 'var(--bg-secondary)', border: '2px solid var(--accent-primary)',
      borderRadius: 8, padding: 20, zIndex: 1000, minWidth: 360,
      boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
    }}>
      <div style={{ color: 'var(--text-primary)', fontSize: 16, fontWeight: 'bold', marginBottom: 12, textAlign: 'center' }}>
        Room name
      </div>
      <input
        type="text"
        value={roomNameInput}
        onChange={e => setRoomNameInput(e.target.value)}
        placeholder="Enter room name"
        maxLength={40}
        autoFocus
        onFocus={e => e.target.select()}
        onKeyDown={e => {
          e.stopPropagation();
          if (e.key === 'Enter') save();
        }}
        style={{
          width: '100%', padding: '8px 12px', fontSize: 14, border: '1px solid var(--border-subtle)',
          borderRadius: 4, background: 'var(--bg-pure)', color: 'var(--text-primary)', marginBottom: 16,
          outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box',
        }}
      />
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button onClick={onClose} style={{
          padding: '8px 16px', fontSize: 14, border: '1px solid var(--border-subtle)', borderRadius: 4,
          background: 'var(--bg-secondary)', color: 'var(--text-primary)', cursor: 'pointer', fontFamily: 'inherit',
        }}>Cancel</button>
        <button onClick={save} style={{
          padding: '8px 16px', fontSize: 14, border: 'none', borderRadius: 4,
          background: 'var(--accent-primary)', color: '#fff', cursor: 'pointer', fontFamily: 'inherit',
        }}>Save</button>
      </div>
    </div>
    </div>
  );
}
