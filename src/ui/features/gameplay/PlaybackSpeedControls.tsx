// The watch speed for autoplay and replays
// Changing it never affects judging, since replay inputs fire on song time

import { useState, useCallback, useEffect, useRef } from 'react';
import { COLORS } from '../../../constants/uiConstants';
import { UI_FONT, MONO_FONT } from '../../../constants/fonts';
import { getUIScale } from '../../uiScaling';
import { audioManager } from '../../../core/managers/audioManager';
import type { ChangeEvent } from 'react';

interface PlaybackSpeedControlsProps {
  show: boolean;
  isPaused: boolean;
  label: string;
}

export function PlaybackSpeedControls({ show, isPaused, label }: PlaybackSpeedControlsProps) {
  const scale = getUIScale();
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const prevShowRef = useRef(false);

  // Starts at the rate the game started at, which is 1.0, or 1.5x for DT
  useEffect(() => {
    if (show && !prevShowRef.current) {
      const currentRate = audioManager.playbackRate || 1.0;
      setPlaybackRate(currentRate);
    }
    prevShowRef.current = show;
  }, [show]);

  const handleSliderChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const rate = parseFloat(e.target.value);
    setPlaybackRate(rate);

    if (audioManager.audioBuffer) {
      try {
        audioManager.setPlaybackRate(rate);
      } catch (err) {
        console.warn(err);
      }
    }
  }, []);

  if (!show) return null;

  return (
    <div style={{
      position: 'absolute',
      top: `${100 * scale}px`,
      right: `${20 * scale}px`,
      padding: `${12 * scale}px ${16 * scale}px`,
      background: 'rgba(0, 0, 0, 0.8)',
      color: '#FFF',
      borderRadius: `${8 * scale}px`,
      fontSize: `${14 * scale}px`,
      fontFamily: UI_FONT,
      zIndex: 999,
      border: `${1 * scale}px solid rgba(255, 255, 255, 0.15)`,
      minWidth: `${180 * scale}px`,
      opacity: isPaused ? 0.5 : 1
    }}>
      <div style={{
        fontSize: `${11 * scale}px`,
        color: 'rgba(255, 255, 255, 0.6)',
        textTransform: 'uppercase',
        letterSpacing: '0.5px',
        marginBottom: `${8 * scale}px`
      }}>
        {label}
      </div>

      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: `${10 * scale}px`
      }}>
        <input
          type="range"
          min="0.25"
          max="2.0"
          step="0.05"
          value={playbackRate}
          onChange={handleSliderChange}
          style={{
            flex: 1,
            height: `${4 * scale}px`,
            cursor: 'pointer',
            accentColor: COLORS.primary || '#4A90D9'
          }}
        />
        <span style={{
          fontSize: `${13 * scale}px`,
          fontFamily: MONO_FONT,
          minWidth: `${45 * scale}px`,
          textAlign: 'right'
        }}>
          {playbackRate.toFixed(2)}x
        </span>
      </div>
    </div>
  );
}
