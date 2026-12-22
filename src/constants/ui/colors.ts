// Canvas UI colours, and the colours for letter grades
import { getCanvasColors } from '../../core/rendering/themeColors';
import { colorWithAlpha } from '../../core/rendering/colorUtils';
import type { Grade } from '../../../shared/types';
import type { ThemeColors } from '../../core/rendering/themeColors';

export const COLORS = {
  background: '#1a1a2e',
  primary: '#6366f1',
  secondary: '#2a2a3e',
  accent: '#86efac',
  text: '#ffffff',
  textSecondary: '#d1d5db',
  textMuted: '#888',
  border: '#444',
  hover: '#3a3a4e',
  error: '#ef4444',
  warning: '#f59e0b',

  // Timeline
  timelineBackground: '#1e1e2e',
  timelinePlayhead: '#6366f1',
  timelinePlayheadShadow: 'rgba(99, 102, 241, 0.3)',
  timelineHover: 'rgba(99, 102, 241, 0.1)',
  timelineProgress: 'rgba(99, 102, 241, 0.3)',

  // Setup mode
  choiceCardBg: '#2a2a3e',
  choiceCardHover: '#3a3a4e',
  choiceCardBorder: '#444',

  // Map status badges
  statusRanked: '#4ade80',
  statusQualified: '#38bdf8',
  statusUnranked: '#888888',
  statusLocal: '#f59e0b',
  statusCustom: '#b5a482',
  statusLoved: '#ff66ab',

  // Key mode capsules: blue for 30K, orange for every extended mode (31K/40K/41K)
  keyMode30: '#3b82f6',
  keyModeExtended: '#f97316',
  keyModeText: '#ffffff',

  // Main menu buttons
  menuButtons: {
    play: { gradient: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)' },
    browse: { gradient: 'linear-gradient(135deg, #00c6fb 0%, #005bea 100%)' },
    editor: { gradient: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)' },
    rankings: { gradient: 'linear-gradient(135deg, #fa709a 0%, #fee140 100%)' },
    logout: { gradient: 'linear-gradient(135deg, #ff5858 0%, #f09819 100%)' },
    login: { gradient: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)' },
    multiplayer: { gradient: 'linear-gradient(135deg, #38ef7d 0%, #1db98c 100%)' }
  }
};

// Themed colours read the live CSS variables that applyTheme.ts sets, so COLORS follows the theme
// The values above are the fallback in tests and node, where there's no page, or before
// the stylesheet loads
const THEMED = {
  background: (t) => t.background,
  primary: (t) => t.primary,
  secondary: (t) => t.secondary,
  text: (t) => t.text,
  textSecondary: (t) => t.textSecondary,
  textMuted: (t) => t.textMuted,
  border: (t) => t.border,
  hover: (t) => t.hover,
  timelineBackground: (t) => t.timelineBackground,
  timelinePlayhead: (t) => t.primary,
  timelinePlayheadShadow: (t) => t.primary && colorWithAlpha(t.primary, 0.3),
  timelineHover: (t) => t.primary && colorWithAlpha(t.primary, 0.1),
  timelineProgress: (t) => t.primary && colorWithAlpha(t.primary, 0.3),
  choiceCardBg: (t) => t.secondary,
  choiceCardHover: (t) => t.hover,
  choiceCardBorder: (t) => t.border,
} satisfies Partial<Record<keyof typeof COLORS, (t: ThemeColors) => string>>;
for (const [key, pick] of Object.entries(THEMED)) {
  const fallback = COLORS[key as keyof typeof COLORS];
  Object.defineProperty(COLORS, key, {
    enumerable: true,
    get: () => (typeof document === 'undefined' ? null : pick(getCanvasColors())) || fallback,
  });
}

// Grade colours, deliberately separate from leaderboard placement colours (gold/silver/bronze)
export const GRADE_COLORS: Readonly<Record<Grade, string>> = {
  SS: '#ffd700', // Gold
  S:  '#c0c0c0', // Silver
  A:  '#4ade80', // Green
  B:  '#60a5fa', // Blue
  C:  '#a78bfa', // Purple
  D:  '#fb923c', // Orange
  F:  '#ef4444', // Red
};

const GRADE_COLOR_FALLBACK = '#888888';

// Case-insensitive
export function getGradeColor(grade: string | null | undefined): string {
  return GRADE_COLORS[String(grade || '').toUpperCase() as Grade] || GRADE_COLOR_FALLBACK;
}
