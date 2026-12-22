// Starts the song `delayInSeconds` from now on a SoundTouch node or a plain buffer source,
// for PlaybackController, which has already cleared the old timers

import { timingSystem } from '../../systems/timing/timingSystem';
import type { AudioManager } from '../audioManager';

export function scheduleSoundTouchPlay(m: AudioManager, delayInSeconds: number): boolean {
  m.soundTouchPlayer.connectSoundTouchNode();

  const when = m.audioContext!.currentTime + delayInSeconds;

  const offset = m.isPaused ? m.pauseTime : 0;
  m.startTime = when;
  m.currentOffset = offset;
  m.isPlaying = true;
  m.isPaused = false;
  m.audioEndedNaturally = false;
  m.scheduledButNotStarted = true;

  // Wait for the node to be ready, then schedule it to start at the right time
  const node = m.soundTouchNode!;
  const scheduleStart = () => {
    // Give up if we're paused, or if this node got replaced while we waited (a retry)
    if (m.isPaused || !m.isPlaying || m.soundTouchNode !== node) {
      return;
    }

    if (!node.ready) {
      setTimeout(scheduleStart, 50);
      return;
    }

    // The worklet can't start in the past, so a node that's ready late starts a moment from now
    // It starts at the song time the clock will be at then, or the audio would lag the whole play
    const rate = m.playbackRate;
    const start = Math.max(when, m.audioContext!.currentTime + 0.01);
    node.tempo = rate;
    // The duration is in real time, so divide by the rate
    node.start(start, offset + (start - when) * rate, m.duration / rate);

    const timeUntilStart = (start - m.audioContext!.currentTime) * 1000;
    if (timeUntilStart > 0) {
      m.audioStartTimer = setTimeout(() => {
        m.audioStartTimer = null;
        m.scheduledButNotStarted = false;
      }, timeUntilStart);
    } else {
      m.scheduledButNotStarted = false;
    }

    node.onended = () => {
      if (m.isPlaying) {
        timingSystem.stopMetronome();
        m.audioEndedNaturally = true;
      }
    };

    if (m.metronomeEnabled && timeUntilStart > 0) {
      m.metronomeStartTimer = setTimeout(() => {
        m.metronomeStartTimer = null;
        if (m.isPlaying) {
          m.startMetronome();
        }
      }, timeUntilStart);
    }
  };

  scheduleStart();
  m.startTimeTracking();
  return true;
}

export function scheduleStandardPlay(m: AudioManager, delayInSeconds: number): boolean {
  m.source = m.audioContext!.createBufferSource();
  m.source.buffer = m.audioBuffer;
  m.source.playbackRate.setValueAtTime(m.playbackRate, m.audioContext!.currentTime);

  m.source.connect(m.gainNode!);
  m.gainNode!.connect(m.audioContext!.destination);

  const when = m.audioContext!.currentTime + delayInSeconds;
  const offset = m.isPaused ? m.pauseTime : 0;

  try {
    m.source.start(when, offset);

    m.startTime = when;
    m.currentOffset = offset;
    m.isPlaying = true;
    m.isPaused = false;
    m.audioEndedNaturally = false;
    m.scheduledButNotStarted = true;

    m.audioStartTimer = setTimeout(() => {
      m.audioStartTimer = null;
      m.scheduledButNotStarted = false;
    }, delayInSeconds * 1000);
  } catch (error) {
    console.error(error);
    m.isPlaying = false;
    return false;
  }

  m.source!.onended = () => {
    if (m.isPlaying) {
      timingSystem.stopMetronome();
      m.audioEndedNaturally = true;
    }
  };

  if (m.metronomeEnabled) {
    m.metronomeStartTimer = setTimeout(() => {
      m.metronomeStartTimer = null;
      if (m.isPlaying) {
        m.startMetronome();
      }
    }, delayInSeconds * 1000);
  }

  m.startTimeTracking();

  return true;
}
