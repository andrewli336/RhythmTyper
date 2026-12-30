// The shared editor dialog frame: the card, title, body, and Cancel and confirm buttons
// Each dialog returns null when it's closed
import type { KeyboardEvent, ReactNode } from 'react';

interface EditorDialogProps {
  title: ReactNode;
  subtitle?: ReactNode;
  children?: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
  confirmLabel?: string;
  confirmDisabled?: boolean;
  escapeKey?: string;
}

export function EditorDialog({
  title, subtitle, children, onClose, onConfirm,
  confirmLabel = 'Save', confirmDisabled = false, escapeKey = 'Escape'
}: EditorDialogProps) {
  // Enter confirms unless confirmDisabled is set, and escapeKey cancels
  // stopPropagation keeps the editor's shortcuts out while typing
  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      if (!confirmDisabled) { e.preventDefault(); onConfirm(); }
    } else if (e.key === escapeKey) {
      e.preventDefault();
      onClose();
    }
  };

  return (
    // Deliberately does NOT close on a backdrop click, which would lose what you typed
    <div style={{ position: 'fixed', inset: 0, zIndex: 999 }} onKeyDown={handleKeyDown}>
    <div style={{
      position: 'absolute',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      background: 'var(--bg-secondary)',
      border: '2px solid var(--accent-primary)',
      borderRadius: '8px',
      padding: '20px',
      zIndex: 1000,
      minWidth: '400px',
      boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3)'
    }}>
      <div style={{
        color: 'var(--text-primary)',
        fontSize: '16px',
        fontWeight: 'bold',
        marginBottom: subtitle != null ? '12px' : '16px',
        textAlign: 'center'
      }}>
        {title}
      </div>

      {subtitle != null && (
        <div style={{ color: 'var(--text-muted)', fontSize: '14px', marginBottom: '16px', textAlign: 'center' }}>
          {subtitle}
        </div>
      )}

      {children}

      <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
        <button
          onClick={onClose}
          style={{
            padding: '8px 16px',
            fontSize: '14px',
            border: '1px solid var(--border-primary)',
            borderRadius: '4px',
            background: 'var(--bg-secondary)',
            color: 'var(--text-primary)',
            cursor: 'pointer'
          }}
        >
          Cancel
        </button>
        <button
          onClick={onConfirm}
          disabled={confirmDisabled}
          style={{
            padding: '8px 16px',
            fontSize: '14px',
            border: 'none',
            borderRadius: '4px',
            background: confirmDisabled ? 'var(--border-primary)' : 'var(--accent-primary)',
            color: 'var(--text-primary)',
            cursor: confirmDisabled ? 'not-allowed' : 'pointer'
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
    </div>
  );
}
