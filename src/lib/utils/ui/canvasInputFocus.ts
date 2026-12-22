// Whether a canvas-drawn text input has focus, which document.activeElement
// can't tell, so app-wide keybinds (fullscreen) leave typed keys alone
let focused = false;

export const setCanvasInputFocused = (value: boolean): void => {
  focused = value;
};

export const isCanvasInputFocused = (): boolean => focused;
