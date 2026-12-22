// The low-pass "muffle" on menu music: source -> lowpass -> gain over the current element
import type { BackgroundMusicManager } from '../backgroundMusicManager';

// Safari before 14.1 only has the prefixed constructor
type WindowWithWebkitAudio = Window & { webkitAudioContext?: typeof AudioContext };

export async function applyMuffle(m: BackgroundMusicManager) {
  if (!m.currentAudio) return;

  try {
    if (m._isDraining) {
      return;
    }

    if (!m.audioContext || m.audioContext.state === 'closed') {
      m.audioContext = new (window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext!)();
    }

    const sourceNeedsRecreation = m.source && m.sourceAudioElement !== m.currentAudio;

    if (!m.source || sourceNeedsRecreation) {
      if (m.source) {
        try {
          m.source.disconnect();
        } catch {
          // Ignore
        }
        m.source = null;
      }

      try {
        // Once it's connected to Web Audio, the element can't play without the context
        m.source = m.audioContext.createMediaElementSource(m.currentAudio);
        m.sourceAudioElement = m.currentAudio;
      } catch {
        // It might already be connected to another context
        return;
      }
    }

    if (!m.filterNode) {
      m.gainNode = m.audioContext.createGain();
      m.gainNode.gain.value = 1;

      m.filterNode = m.audioContext.createBiquadFilter();
      m.filterNode.type = 'lowpass';
      m.filterNode.frequency.value = 20000;

      try {
        m.source!.disconnect();
      } catch {
        // The source wasn't connected, so carry on
      }

      m.source!.connect(m.filterNode);
      m.filterNode.connect(m.gainNode);
      m.gainNode.connect(m.audioContext.destination);
    }

    rampTo(m, m.filterNode.frequency, 400);

    rampTo(m, m.gainNode!.gain, 0.6);
  } catch (error) {
    console.error(error);
  }
}

function rampTo(m: BackgroundMusicManager, param: AudioParam, value: number) {
  const now = m.audioContext!.currentTime;
  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(value, now + 0.01);
}

export function removeMuffle(m: BackgroundMusicManager) {
  if (!m.audioContext || m.audioContext.state === 'closed') {
    return;
  }

  if (!m.filterNode || !m.gainNode) {
    return;
  }

  // Straight back to the source, at once
  if (!m.source) return;
  try {
    m.source.disconnect();
    m.filterNode.disconnect();
    m.gainNode.disconnect();

    m.source.connect(m.audioContext.destination);

    m.filterNode = null;
    m.gainNode = null;
  } catch {
    // The nodes may already be disconnected
  }
}

export function resetAudioNodes(m: BackgroundMusicManager) {
  if (m.filterNode) {
    try {
      m.filterNode.disconnect();
    } catch {
      // Ignore errors
    }
    m.filterNode = null;
  }

  if (m.gainNode) {
    try {
      m.gainNode.disconnect();
    } catch {
      // Ignore errors
    }
    m.gainNode = null;
  }

  // The source is cleaned up separately when the audio element changes
}
