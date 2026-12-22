// Slider ranges, used both to draw the sliders and to clamp values
// Normally a slider has a narrower range, and the Extended limits setting widens it to the schema's

import { getSettingSchema } from '../core/managers/settingsManager';

// The ranges while Extended limits is off, by 'category.key'
export interface Limits {
  min: number;
  max: number;
}

export const NORMAL_LIMITS: Readonly<Record<string, Partial<Limits>>> = {
  'timing.audioOffset': { min: -300, max: 300 },
  'timing.visualOffset': { min: -300, max: 300 },
  'visual.approachRate': { max: 2.0 },
  'visual.approachCircleStartScale': { max: 5.0 },
};

export function getLimits(category: string, key: string, extended: boolean): Limits {
  const { min, max } = getSettingSchema(category, key) as Limits;
  const normal: Partial<Limits> = extended ? {} : (NORMAL_LIMITS[`${category}.${key}`] || {});
  return { min: normal.min ?? min, max: normal.max ?? max };
}

export const clampToLimits = (value: number, { min, max }: Limits): number => Math.min(max, Math.max(min, value));
