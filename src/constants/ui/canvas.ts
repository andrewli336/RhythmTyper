// The game canvas's size, plus the editor timeline and chrome positions that are based on it

export const CANVAS_WIDTH = 1920;
export const CANVAS_HEIGHT = 1080;

// The classic timeline draws a line per note with no key badges to stack, so it stays 65px tall
// settingsEffects.ts sets this, so constants never have to read the settings store
let classicTimelineLayout = false;
export function setClassicTimelineLayout(on: boolean): void { classicTimelineLayout = !!on; }

export const TIMELINE = {
  // 85 is tall enough for a chord's key badges (CHORD_LABEL) to stack
  get height() { return classicTimelineLayout ? 65 : 85; },
  get y() { return CANVAS_HEIGHT - this.height; }, // Sits flush with the bottom of the screen
  padding: 20,
  playheadWidth: 3,
  statusWidth: 160, // Width saved for the Test button on the right
};

export const EDITOR_LAYOUT = {
  tabsY: 100,
  tabsHeight: 60,
  contentMarginTop: 20,    // Between the tabs and the content area
  backgroundClipMarginTop: 0,
  backgroundClipBottomMargin: 80,
  controlButtonsHeight: 35, // The control buttons above the timeline
  controlButtonsMargin: 35, // Between them and the timeline
  get contentY() { return this.tabsY + this.tabsHeight + this.contentMarginTop; }, // 180
  get backgroundClipY() { return this.contentY + this.backgroundClipMarginTop; },
  get controlButtonsY() { return TIMELINE.y - this.controlButtonsHeight - this.controlButtonsMargin; },
};
