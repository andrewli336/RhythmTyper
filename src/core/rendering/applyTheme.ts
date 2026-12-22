import { invalidateCanvasColorCache } from './themeColors';
import { deriveTheme } from './deriveTheme';
import settingsManager from '../managers/settingsManager';

// Spreads ui.themeBackground and ui.themeAccent into index.css's variables (settingsEffects reapplies it)
export const applyTheme = () => {
  const colors = deriveTheme(settingsManager.get('ui.themeBackground'), settingsManager.get('ui.themeAccent'));
  const root = document.documentElement;
  Object.entries(colors).forEach(([key, value]) => {
    root.style.setProperty(`--${key.replace(/([A-Z])/g, '-$1').toLowerCase()}`, value);
  });
  invalidateCanvasColorCache();
};

if (typeof window !== 'undefined') {
  applyTheme();
}
