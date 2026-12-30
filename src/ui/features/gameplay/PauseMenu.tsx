// The pause menu overlay

import { COLORS } from '../../../constants/uiConstants';
import { UI_FONT } from '../../../constants/fonts';
import { getUIScale } from '../../uiScaling';

interface PauseMenuProps {
  show: boolean;
  onResume: () => void;
  onRetry: () => void;
  onBackToMenu: () => void;
  testMode?: boolean;
  songProgress: number;
  selectedIndex?: number;
}

// songProgress is a percentage (0-100)
export function PauseMenu({
  show, onResume, onRetry, onBackToMenu, testMode, songProgress, selectedIndex = 0
}: PauseMenuProps) {
  const scale = getUIScale();

  if (!show) return null;

  return (
    <>
      <div style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        backgroundColor: 'rgba(0, 0, 0, 0.7)',
        zIndex: 1000
      }} />

      <div style={{
        position: 'absolute',
        top: '55%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        zIndex: 1001,
        textAlign: 'center'
      }}>
        <div style={{
          backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--bg-primary') || COLORS.background,
          border: `${3 * scale}px solid ${COLORS.border}`,
          borderRadius: `${12 * scale}px`,
          padding: `${40 * scale}px`,
          minWidth: `${300 * scale}px`
        }}>
          <h2 style={{
            color: COLORS.text,
            fontFamily: UI_FONT,
            fontSize: `${28 * scale}px`,
            margin: `0 0 ${30 * scale}px 0`,
            fontWeight: 'bold'
          }}>
            Game Paused
          </h2>

          <div style={{
            display: 'flex',
            flexDirection: 'column',
            gap: `${15 * scale}px`
          }}>
            {([
              [onResume, 'Resume', COLORS.secondary, COLORS.text],
              [onRetry, 'Retry', COLORS.secondary, COLORS.text],
              [onBackToMenu, testMode ? 'Back to editor' : 'Back to menu', 'transparent', COLORS.textSecondary],
            ] as const).map(([onClick, label, idleBackground, idleColor], index) => {
              const selected = selectedIndex === index;
              return (
                <button
                  key={index}
                  onClick={onClick}
                  style={{
                    padding: `${12 * scale}px ${24 * scale}px`,
                    backgroundColor: selected ? COLORS.primary : idleBackground,
                    color: selected ? COLORS.text : idleColor,
                    border: `${2 * scale}px solid ${selected ? 'transparent' : COLORS.border}`,
                    borderRadius: `${8 * scale}px`,
                    fontSize: `${16 * scale}px`,
                    fontFamily: UI_FONT,
                    cursor: 'pointer'
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <p style={{
          color: COLORS.textSecondary,
          fontFamily: UI_FONT,
          fontSize: `${14 * scale}px`,
          marginTop: `${20 * scale}px`
        }}>
          Song progress: {songProgress}%
        </p>
      </div>
    </>
  );
}
