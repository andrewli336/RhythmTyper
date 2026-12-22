// The pointer's last position, for the fake mousemove sent when the list moves under a
// still cursor
// It's kept at module level so it survives song select unmounting during gameplay

let last: { clientX: number; clientY: number } | null = null;

export const rememberMousePosition = (e: { clientX: number; clientY: number }): void => {
  last = { clientX: e.clientX, clientY: e.clientY };
};

export const hasLastMousePosition = (): boolean => last !== null;

export const replayLastMouseMove = (element: EventTarget | null | undefined): void => {
  if (!last) return;
  element?.dispatchEvent(new MouseEvent('mousemove', { clientX: last.clientX, clientY: last.clientY, bubbles: true }));
};
