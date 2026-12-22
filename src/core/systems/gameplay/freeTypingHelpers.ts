// Free typing, outside of any section, is shown and replayed but never judged
export interface FreeTypingState {
  active: boolean;
  text: string;
  opacity: number;
}

export function toggleFreeTyping(ft: FreeTypingState): void {
  if (ft.active) {
    dismissFreeTyping(ft);
  } else {
    ft.active = true;
    ft.text = '';
    ft.opacity = 1;
  }
}

// Ends at once rather than with a renderer-only fade, so the next keystroke goes into the
// section, headless too
export function dismissFreeTyping(ft: FreeTypingState): void {
  ft.opacity = 0;
  ft.active = false;
  ft.text = '';
}

export function freeTypingChar(ft: FreeTypingState, char: string): void {
  ft.text += char;
}

export function freeTypingBackspace(ft: FreeTypingState): void {
  if (ft.text.length > 0) {
    ft.text = ft.text.slice(0, -1);
  }
}
