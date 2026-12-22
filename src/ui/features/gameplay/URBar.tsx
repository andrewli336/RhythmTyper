// The Unstable Rate bar: a tick per hit's timing over the judgment windows
import { useState, useEffect, useRef, type CSSProperties } from 'react';

const TICK_FADE_MS = 1000;

interface Tick {
  id: number;
  timing: number;
  timestamp: number;
}

interface URBarProps {
  // The last hit's offset in seconds, where positive is early
  // It's a new object for every hit
  lastHitTiming: { value?: number } | null;
  // Milliseconds
  timingWindows: { great: number; good: number; ok: number };
  scale: number;
  isPaused: boolean;
  // The watch speed from the autoplay and replay slider, which ticks fade at
  getSpeed: () => number;
}

const URBar = ({ lastHitTiming, timingWindows, scale, isPaused, getSpeed }: URBarProps) => {
  const [activeTicks, setActiveTicks] = useState<Tick[]>([]);
  const pauseStartRef = useRef<number | null>(null);

  const { great: perfectWindow, good: goodWindow, ok: okWindow } = timingWindows;
  const barHeight = 10 * scale;

  useEffect(() => {
    if (isPaused) {
      pauseStartRef.current = Date.now();
    } else if (pauseStartRef.current !== null) {
      // Shifts ticks by the paused time so they carry on fading where they were
      const pauseDuration = Date.now() - pauseStartRef.current;
      setActiveTicks(prev => prev.map(tick => ({
        ...tick,
        timestamp: tick.timestamp + pauseDuration
      })));
      pauseStartRef.current = null;
    }
  }, [isPaused]);

  useEffect(() => {
    if (lastHitTiming?.value !== undefined) {
      // Flipped, because a positive timeDiff is early and drawn on the left
      const timingMs = -lastHitTiming.value * 1000;

      if (Math.abs(timingMs) <= okWindow) {
        const newTick = {
          id: Date.now() + Math.random(),
          timing: timingMs,
          timestamp: Date.now()
        };

        setActiveTicks(prev => [...prev, newTick]);
      }
    }
  }, [lastHitTiming, okWindow]);

  useEffect(() => {
    if (isPaused) return;

    const cleanup = setInterval(() => {
      const now = Date.now();
      const speed = getSpeed();
      // Keeps the same array when nothing expired, or every tick re-renders the bar
      setActiveTicks(prev => {
        const kept = prev.filter(tick => (now - tick.timestamp) * speed < TICK_FADE_MS);
        return kept.length === prev.length ? prev : kept;
      });
    }, 100);

    return () => clearInterval(cleanup);
  }, [isPaused, getSpeed]);

  // Percent along the bar, which spans the ok window on both sides
  const positionOf = (timingMs: number) =>
    Math.max(0, Math.min(100, ((timingMs + okWindow) / (2 * okWindow)) * 100));

  // Frozen while paused
  const tickOpacity = (timestamp: number) => {
    const now = isPaused && pauseStartRef.current ? pauseStartRef.current : Date.now();
    const age = (now - timestamp) * getSpeed();
    return Math.max(0, 1 - (age / TICK_FADE_MS));
  };

  // Drawn in this order: ok, good, then perfect on top
  const segments: [from: number, to: number, color: string][] = [
    [0, positionOf(-goodWindow), '#ff8800'],
    [positionOf(goodWindow), 100, '#ff8800'],
    [positionOf(-goodWindow), positionOf(-perfectWindow), '#ffff00'],
    [positionOf(perfectWindow), positionOf(goodWindow), '#ffff00'],
    [positionOf(-perfectWindow), positionOf(perfectWindow), '#00ff00'],
  ];

  const containerStyle: CSSProperties = {
    position: 'absolute',
    left: '50%',
    transform: 'translateX(-50%)',
    bottom: '50px',
    zIndex: 1000,
    pointerEvents: 'none'
  };

  const barStyle: CSSProperties = {
    width: `${360 * scale}px`,
    height: `${barHeight}px`,
    backgroundColor: '#333333',
    border: `${2 * scale}px solid #666666`,
    borderRadius: `${3 * scale}px`,
    position: 'relative',
    overflow: 'visible'
  };

  return (
    <div style={containerStyle}>
      <div style={barStyle}>
        {segments.map(([from, to, color], i) => (
          <div key={i} style={{
            position: 'absolute',
            top: 0,
            left: `${from}%`,
            width: `${to - from}%`,
            height: '100%',
            backgroundColor: color,
            opacity: 0.7
          }} />
        ))}

        {activeTicks.map(tick => (
          <div key={tick.id} style={{
            position: 'absolute',
            top: `${-6 * scale}px`,
            left: `${positionOf(tick.timing)}%`,
            width: `${2 * scale}px`,
            height: `${barHeight + 12 * scale}px`,  // Sticks out 6px past the bar on each side
            backgroundColor: '#ffffff',
            borderRadius: `${1 * scale}px`,
            opacity: tickOpacity(tick.timestamp),
            transform: 'translateX(-50%)',
            boxShadow: '0 0 4px rgba(255, 255, 255, 0.8)',
            zIndex: 1
          }} />
        ))}
      </div>
    </div>
  );
};

export default URBar;
