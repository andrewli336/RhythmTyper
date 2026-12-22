// Keeps reapplying the scroll across frames until the page is tall enough
// (rows render a tick after mount), giving up if the player scrolls
export function restoreScrollWhenReady(
  position: number | null | undefined, { timeout = 4000 }: { timeout?: number } = {},
): () => void {
  if (typeof position !== 'number' || position <= 0) {
    window.scrollTo(0, 0);
    return () => {};
  }

  let frame: number | null = null;
  const deadline = performance.now() + timeout;

  const stop = () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    window.removeEventListener('wheel', stop);
    window.removeEventListener('touchstart', stop);
    window.removeEventListener('keydown', stop);
  };

  const tick = () => {
    window.scrollTo(0, position!);
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    if (maxScroll >= position! || performance.now() >= deadline) {
      stop();
      return;
    }
    frame = requestAnimationFrame(tick);
  };

  window.addEventListener('wheel', stop, { passive: true });
  window.addEventListener('touchstart', stop, { passive: true });
  window.addEventListener('keydown', stop);

  frame = requestAnimationFrame(tick);

  return stop;
}
