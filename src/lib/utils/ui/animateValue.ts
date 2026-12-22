export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

// A frame-driven ease-out (`duration` in ms), returning a cancel function
interface AnimateValueOptions {
  from?: number;
  to?: number;
  duration: number;
  onStep: (value: number) => void;
  onDone?: () => void;
  // Checked every frame, and returning true ends the animation without calling onDone
  shouldStop?: () => boolean;
}

export const animateValue = ({ from = 0, to = 1, duration, onStep, onDone, shouldStop }: AnimateValueOptions): (() => void) => {
  const startTime = Date.now();
  const distance = to - from;
  let frame: number | null = null;

  const step = () => {
    if (shouldStop?.()) return;

    const progress = Math.min((Date.now() - startTime) / duration, 1);
    onStep(from + distance * easeOutCubic(progress));

    if (progress < 1) {
      frame = requestAnimationFrame(step);
    } else {
      onDone?.();
    }
  };

  frame = requestAnimationFrame(step);

  return () => {
    if (frame !== null) cancelAnimationFrame(frame);
  };
};
