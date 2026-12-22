import { useState, useEffect, type ReactNode } from 'react';
import { SkinParser, defaultSkinColors } from "../../core/rendering/skinParser";
import type { ActiveSkin, SkinColors, SkinType } from "../../core/rendering/skinParser";
import type { UploadedSkins } from "../../core/managers/settingsManager";
import type { ColorSkin } from "../../constants/defaultColorSkin";
import { encodeSkin, restoreSkinParser } from "../../core/rendering/skinStorage";
import { refreshColorSkin } from "../../core/rendering/colorSkinManager";
import { setActiveRtsSkinSnapSettings, clearActiveRtsSkinSnapSettings } from "../../core/systems/editor/timing/snapColorUtils";
import settingsManager from "../../core/managers/settingsManager";
import { SkinContext, type SkinContextValue, type SkinData } from "../../hooks/useSkin";

// The RTS hex color props would override the RGBA custom colors, so we strip them
const stripRtsColorProps = (colors: SkinColors): SkinColors => {
  const cleaned = { ...colors };
  delete cleaned.approachCircle;
  delete cleaned.holdNote;
  delete cleaned.holdNoteActive;
  delete cleaned.keyApproachCircles;
  return cleaned;
};

const buildCustomSkin = (colors: SkinColors): ActiveSkin => ({
  type: 'custom',
  colors: stripRtsColorProps({ ...defaultSkinColors, ...colors }),
  parser: null,
  name: 'Custom Colors'
});

interface SkinProviderProps {
  children: ReactNode;
}

export const SkinProvider = ({ children }: SkinProviderProps) => {
  // type is 'default', 'custom' or 'rts', and parser is a SkinParser, only set for RTS
  const [activeSkin, setActiveSkin] = useState<ActiveSkin>({
    type: 'default',
    colors: { ...defaultSkinColors },
    parser: null,
    name: 'Default'
  });

  const [customColors, setCustomColors] = useState<SkinColors>(() => {
    return settingsManager.get('skin.customColors') || { ...defaultSkinColors };
  });

  const [uploadedSkins, setUploadedSkins] = useState<UploadedSkins>(() => settingsManager.getUploadedSkins());

  const storeSkinData = async (name: string, parser: SkinParser) => {
    const skinData = await encodeSkin(name, parser);

    const newUploadedSkins = {
      ...uploadedSkins,
      [name]: skinData
    };

    setUploadedSkins(newUploadedSkins);
    settingsManager.setUploadedSkins(newUploadedSkins);
  };

  const setActiveSkinSelection = (type: SkinType, name = '') => {
    settingsManager.set('skin.activeSkinType', type);
    settingsManager.set('skin.activeSkinName', name);
  };

  // Lays the parser's colours over the current base (custom colours or the defaults)
  const applyRtsParser = (parser: SkinParser, skinName: string) => {
    const baseColors = activeSkin.type === 'custom' ? customColors : defaultSkinColors;
    const finalColors = { ...baseColors, ...parser.getColors() };

    if (activeSkin.parser && activeSkin.parser !== parser) {
      activeSkin.parser.cleanup();
    }

    setActiveSkin({
      type: 'rts',
      colors: finalColors,
      parser,
      name: skinName
    });

    if (parser.skinData!.snapColoringEnabled !== undefined) {
      setActiveRtsSkinSnapSettings(
        parser.skinData!.snapColoringEnabled,
        parser.skinData!.snapColors
      );
    } else {
      clearActiveRtsSkinSnapSettings();
    }

    setActiveSkinSelection('rts', skinName);
  };

  const loadStoredSkin = async (skinName: string, skins = uploadedSkins) => {
    const storedSkin = skins[skinName];
    if (!storedSkin) return false;

    const parser = await restoreSkinParser(storedSkin);

    applyRtsParser(parser, skinName);
    return true;
  };

  useEffect(() => {
    const savedSkinType = settingsManager.get('skin.activeSkinType');
    const savedSkinName = settingsManager.get('skin.activeSkinName');

    if (savedSkinType === 'custom') {
      // Restore without saving, since the selection is already saved
      setActiveSkin(buildCustomSkin(customColors));
    } else if (savedSkinType === 'rts' && savedSkinName && uploadedSkins[savedSkinName]) {
      loadStoredSkin(savedSkinName).catch((error) => console.error(error));
    }
    // Restores the saved skin once, on mount
    // Later changes go through the setters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setDefaultSkin = () => {
    if (activeSkin.parser) {
      activeSkin.parser.cleanup();
    }

    clearActiveRtsSkinSnapSettings();

    setActiveSkin({
      type: 'default',
      colors: { ...defaultSkinColors },
      parser: null,
      name: 'Default'
    });
    setActiveSkinSelection('default');
  };

  const setCustomColorsSkin = (colors: SkinColors) => {
    if (activeSkin.parser) {
      activeSkin.parser.cleanup();
    }

    clearActiveRtsSkinSnapSettings();

    const customSkin = buildCustomSkin(colors);
    const newColors = customSkin.colors;

    setCustomColors(newColors);
    setActiveSkin(customSkin);
    setActiveSkinSelection('custom');
    // It's stored as a full ColorSkin, since buildCustomSkin already merged it over the defaults
    settingsManager.set('skin.customColors', newColors as ColorSkin);

    refreshColorSkin();
  };

  const loadRtsSkin = async (file: File) => {
    const parser = new SkinParser();
    try {
      await parser.loadFromFile(file);

      let skinName = file.name.replace(/\.(rts|zip)$/i, '');
      let counter = 1;
      while (uploadedSkins[skinName]) {
        skinName = `${file.name.replace(/\.(rts|zip)$/i, '')} (${counter})`;
        counter++;
      }

      await storeSkinData(skinName, parser);

      applyRtsParser(parser, skinName);
      return true;
    } catch {
      return false;
    }
  };

  const selectUploadedSkin = async (skinName: string) => {
    return await loadStoredSkin(skinName);
  };

  const deleteUploadedSkin = (skinName: string) => {
    if (activeSkin.type === 'rts' && activeSkin.name === skinName) {
      setDefaultSkin();
    }

    const newUploadedSkins = { ...uploadedSkins };
    delete newUploadedSkins[skinName];

    setUploadedSkins(newUploadedSkins);
    settingsManager.setUploadedSkins(newUploadedSkins);
  };

  const rtsParser = activeSkin.type === 'rts' ? activeSkin.parser : null;

  const getKeyImage = (key: string, isPressed = false) =>
    rtsParser ? rtsParser.getKeyImage(key, isPressed) : null;

  const getSoundUrl = (soundName: string) =>
    rtsParser ? rtsParser.getSoundUrl(soundName) : null;

  const getHitsoundUrl = (hitsoundName: string) =>
    rtsParser ? rtsParser.getHitsoundUrl(hitsoundName) : null;

  const getJudgmentImage = (judgmentType: string) =>
    rtsParser ? rtsParser.getJudgmentImage(judgmentType) : null;

  // null for the default skin, so callers use their own hardcoded defaults
  const getGameplayColors = (): SkinColors | null => {
    if (activeSkin.type === 'rts') {
      return activeSkin.colors || {};
    } else if (activeSkin.type === 'custom') {
      return customColors || {};
    } else {
      return null;
    }
  };

  // Same as the gameplay colors, but {} (not null) for the default skin
  const getComposeColors = (): SkinColors => getGameplayColors() ?? {};

  const getSkinData = (): SkinData => {
    return {
      type: activeSkin.type,
      colors: getGameplayColors(),
      getKeyImage: activeSkin.type === 'rts' ? getKeyImage : () => null,
      getSoundUrl: activeSkin.type === 'rts' ? getSoundUrl : () => null,
      getHitsoundUrl: activeSkin.type === 'rts' ? getHitsoundUrl : () => null,
      getJudgmentImage: activeSkin.type === 'rts' ? getJudgmentImage : () => null,
      parser: activeSkin.parser
    };
  };

  // Re-applies the stored skin straight away, for example after a settings import
  const reloadFromStorage = async () => {
    const colors = settingsManager.get('skin.customColors') || { ...defaultSkinColors };
    setCustomColors(colors);
    refreshColorSkin();

    const type = settingsManager.get('skin.activeSkinType') || 'default';
    const name = settingsManager.get('skin.activeSkinName') || '';
    // Read again, since "Reset all" clears them
    const skins = settingsManager.getUploadedSkins();
    setUploadedSkins(skins);

    if (type === 'custom') {
      setCustomColorsSkin(colors);
    } else if (type === 'rts' && name && skins[name]) {
      // Uploaded skins aren't part of an import, so it might still be here
      await loadStoredSkin(name, skins);
    } else {
      setDefaultSkin();
    }
  };

  const value: SkinContextValue = {
    activeSkin, customColors, uploadedSkins, reloadFromStorage, setDefaultSkin,
    setCustomColorsSkin, loadRtsSkin, selectUploadedSkin, deleteUploadedSkin, getKeyImage,
    getSoundUrl, getHitsoundUrl, getJudgmentImage, getComposeColors, getGameplayColors,
    getSkinData
  };

  return (
    <SkinContext.Provider value={value}>
      {children}
    </SkinContext.Provider>
  );
};