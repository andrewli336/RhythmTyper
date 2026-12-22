// A mouse event's position in the selection canvas's own coordinates
export const canvasPoint = (canvas: HTMLCanvasElement, e: { clientX: number; clientY: number }): { x: number; y: number } => {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
};
