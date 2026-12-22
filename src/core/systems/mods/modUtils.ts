import { hexToRgba } from '../../rendering/colorUtils';
import { modsManager, modRank } from './modsSystem';
import type { RecordedModSettings } from '../gameplay/gameplayConfig';

interface ModColor {
  bg: string;
  border: string;
  text: string;
}

// Sorts short names into MOD_ORDER, with unknown names kept in order at the end
export function sortMods(mods: readonly string[] | null | undefined): string[] {
  if (!Array.isArray(mods)) return [];
  return [...mods].sort((a, b) => modRank(a) - modRank(b));
}

// `modSettings` is the play's unranked mod values, so CR and CO show what they were played at
export function formatMods(
  mods: readonly string[] | null | undefined, separator = ', ', modSettings: RecordedModSettings | null = null
): string {
  return sortMods(mods).map(mod => modLabel(mod, modSettings)).join(separator);
}

const FALLBACK_MOD_COLOR: ModColor = { bg: 'rgba(128, 128, 128, 0.3)', border: '#808080', text: '#808080' };

// Comes from the mod's own `color` (modsSystem.ts), so every screen draws a mod the same way
export function getModColor(mod: string): ModColor {
  const color = modsManager.getAllMods().find(def => def.shortName === mod)?.color;
  const bg = color && hexToRgba(color, 0.3);
  return bg ? { bg, border: color, text: color } : FALLBACK_MOD_COLOR;
}
// The chip's text: the short name, or the value it was played at for CR ("1.25x") and CO ("OD 7.5")
export function modLabel(mod: string, modSettings: RecordedModSettings | null | undefined): string {
  if (mod === 'CR' && typeof modSettings?.rate === 'number') {
    return `${Number(modSettings.rate.toFixed(2))}x`;
  }
  if (mod === 'CO' && typeof modSettings?.od === 'number') {
    return `OD ${Number(modSettings.od.toFixed(1))}`;
  }
  return mod;
}
