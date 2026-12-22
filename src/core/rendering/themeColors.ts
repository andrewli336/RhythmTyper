// CSS variable values, for drawing on the canvas
export const getThemeColor = (varName: string): string =>
  getComputedStyle(document.documentElement).getPropertyValue(varName).trim();

// A type alias instead of an interface, so it can still be assigned to a string record
export type ThemeColors = {
  background: string;
  primary: string;
  secondary: string;
  tertiary: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  panel: string;
  hover: string;
  metronomeActive: string;
  timelineBackground: string;
  accentPrimaryHover: string;
};

// Cached, or it'd be a DOM query per colour every frame
let cachedColors: ThemeColors | null = null;

// Call this when the theme changes
export const invalidateCanvasColorCache = () => {
  cachedColors = null;
};

export const getCanvasColors = (): ThemeColors => cachedColors ??= {
  background: getThemeColor('--bg-primary'),
  primary: getThemeColor('--accent-primary'),
  secondary: getThemeColor('--bg-secondary'),
  tertiary: getThemeColor('--bg-tertiary'),
  text: getThemeColor('--text-primary'),
  textSecondary: getThemeColor('--text-secondary'),
  textMuted: getThemeColor('--text-muted'),
  border: getThemeColor('--border-primary'),
  panel: '#000000', // Editor panels (hitsound, layers) use a solid black background
  hover: getThemeColor('--bg-panel-hover'),
  metronomeActive: getThemeColor('--status-success'),
  timelineBackground: getThemeColor('--bg-primary'),
  accentPrimaryHover: getThemeColor('--accent-primary-hover'),
};
