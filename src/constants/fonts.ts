// Font settings in one place, so GLOBAL_FONT_FAMILY changes every font
export const GLOBAL_FONT_FAMILY = 'Nunito';

export const UI_FONT = `"${GLOBAL_FONT_FAMILY}", sans-serif`;

export const SYSTEM_FONT = `"${GLOBAL_FONT_FAMILY}", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;

export const MONO_FONT = `"${GLOBAL_FONT_FAMILY}", monospace`;

// For CSS files, since they can't import JS
export const CSS_FONT_FAMILY = `'${GLOBAL_FONT_FAMILY}', system-ui, Avenir, Helvetica, Arial, sans-serif`;

type FontType = 'ui' | 'system' | 'mono';

export const getFont = (size: number, weight: string | number = 'normal', type: FontType = 'ui'): string => {
  const fontFamily = type === 'system' ? SYSTEM_FONT : type === 'mono' ? MONO_FONT : UI_FONT;
  const weightStr = weight === 'normal' ? '' : `${weight} `;
  return `${weightStr}${size}px ${fontFamily}`;
};

