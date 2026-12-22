import { createContext, useContext } from 'react';
import type { ActiveSkin, JudgmentImage, KeyImage, SkinColors, SkinParser, SkinType } from '../core/rendering/skinParser';
import type { UploadedSkins } from '../core/managers/settingsManager';

export interface SkinData {
  type: SkinType;
  colors: SkinColors | null;
  getKeyImage: (key: string, isPressed?: boolean) => KeyImage | null;
  getSoundUrl: (soundName: string) => string | null;
  getHitsoundUrl: (hitsoundName: string) => string | null;
  getJudgmentImage: (judgmentType: string) => JudgmentImage | null;
  parser: SkinParser | null;
}

// SkinProvider's value (ui/shared/SkinProvider.tsx)
export interface SkinContextValue {
  activeSkin: ActiveSkin;
  customColors: SkinColors;
  uploadedSkins: UploadedSkins;
  reloadFromStorage: () => Promise<void>;
  setDefaultSkin: () => void;
  setCustomColorsSkin: (colors: SkinColors) => void;
  loadRtsSkin: (file: File) => Promise<boolean>;
  selectUploadedSkin: (skinName: string) => Promise<boolean>;
  deleteUploadedSkin: (skinName: string) => void;
  getKeyImage: (key: string, isPressed?: boolean) => KeyImage | null;
  getSoundUrl: (soundName: string) => string | null;
  getHitsoundUrl: (hitsoundName: string) => string | null;
  getJudgmentImage: (judgmentType: string) => JudgmentImage | null;
  getComposeColors: () => SkinColors;
  getGameplayColors: () => SkinColors | null;
  getSkinData: () => SkinData;
}

// Kept apart from SkinProvider so that file only exports a component, for fast refresh
export const SkinContext = createContext<SkinContextValue | undefined>(undefined);

export const useSkin = (): SkinContextValue => {
  const context = useContext(SkinContext);
  if (!context) {
    throw new Error('useSkin must be used within SkinProvider');
  }
  return context;
};
