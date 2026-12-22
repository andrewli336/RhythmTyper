// Editor test-play before gameplay mounts: loading progress, or the error
import type { CSSProperties } from 'react';
import { UI_FONT } from '../../../constants/fonts';

const overlayStyle: CSSProperties = {
  position: 'fixed',
  top: 0,
  left: 0,
  width: '100%',
  height: '100%',
  backgroundColor: 'var(--bg-primary)',
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
  alignItems: 'center',
  zIndex: 1000
};

const buttonStyle: CSSProperties = {
  backgroundColor: 'var(--bg-secondary)',
  color: 'var(--text-secondary)',
  border: '1px solid var(--border-primary)',
  borderRadius: '6px',
  fontFamily: UI_FONT,
  cursor: 'pointer'
};

// The loading bar, with a Cancel button that leaves test-play
interface TestPlayLoadingProps {
  progress: number;
  onCancel: () => void;
}

export function TestPlayLoading({ progress, onCancel }: TestPlayLoadingProps) {
  return (
    <div style={overlayStyle}>
      <div style={{
        color: '#ffffff',
        fontSize: '24px',
        fontFamily: UI_FONT,
        marginBottom: '20px'
      }}>
        Loading Test Gameplay...
      </div>

      <div style={{
        width: '300px',
        height: '4px',
        backgroundColor: 'var(--bg-secondary)',
        borderRadius: '2px',
        overflow: 'hidden',
        marginBottom: '10px'
      }}>
        <div style={{
          width: `${progress * 100}%`,
          height: '100%',
          backgroundColor: 'var(--accent-primary)',
        }} />
      </div>

      <div style={{
        color: 'var(--text-muted)',
        fontSize: '14px',
        fontFamily: UI_FONT
      }}>
        {Math.round(progress * 100)}%
      </div>

      <button
        onClick={onCancel}
        style={{ ...buttonStyle, marginTop: '20px', padding: '8px 16px', fontSize: '14px' }}
      >
        Cancel
      </button>
    </div>
  );
}

// The error from loading, with a way back to the editor
interface TestPlayErrorProps {
  message: string;
  onBack: () => void;
}

export function TestPlayError({ message, onBack }: TestPlayErrorProps) {
  return (
    <div style={overlayStyle}>
      <div style={{
        color: '#ef4444',
        fontSize: '24px',
        fontFamily: UI_FONT,
        marginBottom: '20px'
      }}>
        Failed to Load Test Gameplay
      </div>

      <div style={{
        color: 'var(--text-muted)',
        fontSize: '16px',
        fontFamily: UI_FONT,
        marginBottom: '20px',
        textAlign: 'center',
        maxWidth: '400px'
      }}>
        {message}
      </div>

      <button
        onClick={onBack}
        style={{ ...buttonStyle, padding: '12px 24px', fontSize: '16px' }}
      >
        Back to Editor
      </button>
    </div>
  );
}
