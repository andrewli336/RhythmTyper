// Keyboard keys drawn with the active skin's image, or else its colours
import { getKeyStyle, getColorSkin } from './colorSkinManager';
import { rgbaToCss } from './colorUtils';
import { getFont } from '../../constants/fonts';
import settingsManager from "../managers/settingsManager";
import { isImageReady } from './simpleCanvasSetup';
import { addShapePath, drawShape } from './skinShapes';
import type { KeyState, KeyStyle } from './colorSkinManager';
import type { KeyImage, SkinColors, SkinSource } from './skinParser';
import type { PathBuilder } from './mineSpikes';

interface HitEffectGlow {
  intensity: number;
  color: string;
}

interface KeyGlow {
  glowIntensity: number;
  glowColor: string;
}

interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

// What every key drawer takes
interface KeyDrawState {
  isPressed: boolean;
  isHovered: boolean;
  hitEffectGlow?: HitEffectGlow | null;
  skinData?: SkinSource | null;
  keyOpacity?: number;
  animationScale?: number;
}

interface KeyDrawOptions extends KeyDrawState {
  keyLabel: string;
  x: number;
  y: number;
  size: number;
}

interface SpacebarDrawOptions extends KeyDrawState {
  x: number;
  y: number;
  width: number;
  height: number;
}

// The spacebar's key identity, spelled the way note data and the colour maps spell it
const SPACEBAR_KEY = ' ';

// Draws a glow strictly OUTSIDE a key shape, so it never tints a translucent key body
const drawOuterGlow = (ctx: CanvasRenderingContext2D, { glowColor, glowIntensity }: KeyGlow, addPath: (c: PathBuilder) => void, bounds: Bounds) => {
  if (!(glowIntensity > 0)) return;
  const pad = glowIntensity + 4; // How far the halo reaches past the shape
  ctx.save();
  ctx.beginPath();
  ctx.rect(bounds.x - pad, bounds.y - pad, bounds.w + pad * 2, bounds.h + pad * 2);
  addPath(ctx);
  ctx.clip('evenodd');
  ctx.globalAlpha = 1.0;
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = glowIntensity;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.fillStyle = glowColor;
  ctx.beginPath();
  addPath(ctx);
  ctx.fill();
  ctx.restore();
};

const keyShapeBounds = (cx: number, cy: number, radius: number): Bounds => ({ x: cx - radius, y: cy - radius, w: radius * 2, h: radius * 2 });

// The halo around a key from the press or hover, with a hit effect's glow over either
const keyGlow = (
  isPressed: boolean, isHovered: boolean, hitEffectGlow: HitEffectGlow | null, { isDefaultSkin, customColors }: SkinKind
): KeyGlow => {
  const pressGlow = settingsManager.get('visual.keyPressGlowIntensity') / 100;
  let glowIntensity = 0;
  let glowColor = customColors.approachCircle || '#3b82f6';

  if (isPressed) {
    if (isDefaultSkin) {
      glowIntensity = 75 * pressGlow;
      glowColor = '#3b82f6';
    } else if (customColors.keyPressedColor && typeof customColors.keyPressedColor === 'object' && customColors.keyPressedColor.a > 0) {
      const rgba = customColors.keyPressedColor;
      glowIntensity = 75 * rgba.a * pressGlow;
      glowColor = `rgba(${rgba.r}, ${rgba.g}, ${rgba.b}, ${rgba.a})`;
    }
  } else if (isHovered) {
    glowIntensity = 5;
    glowColor = customColors.approachCircle || '#60a5fa';
  }

  if (hitEffectGlow) return { glowIntensity: Math.max(glowIntensity, hitEffectGlow.intensity), glowColor: hitEffectGlow.color };
  return { glowIntensity, glowColor };
};

interface SkinKind {
  isDefaultSkin: boolean;
  isCustomSkin: boolean;
  customColors: SkinColors;
}

// The colours a key is drawn from: an .rts or custom skin's, {} for the default skin
const skinKind = (skinData: SkinSource | null | undefined): SkinKind => {
  const activeSkin = skinData?.activeSkin;
  const isCustomSkin = activeSkin?.type === 'custom';
  return {
    isDefaultSkin: activeSkin?.type === 'default',
    isCustomSkin,
    customColors: activeSkin && (activeSkin.type === 'rts' || isCustomSkin) ? activeSkin.colors : {},
  };
};

// Custom skins disable the pressed colour with opacity 0
const keyStateOf = (isPressed: boolean, isHovered: boolean, isCustomSkin: boolean, customColors: SkinColors): KeyState => {
  const pressedColorDisabled = isCustomSkin && customColors.keyPressedColor && customColors.keyPressedColor.a === 0;
  if (isPressed && !pressedColorDisabled) return 'pressed';
  return isHovered ? 'hover' : 'normal';
};

// A key's look in a state, shared with the spacebar (' ') so per-key .rts colours apply to it too
const resolveKeyStyle = (
  keyLabel: string, keyState: KeyState, isDefaultSkin: boolean, isCustomSkin: boolean, customColors: SkinColors
): KeyStyle => {
  if (isDefaultSkin) {
    return {
      fillColor: keyState === 'pressed' ? '#6366f1' : (keyState === 'hover' ? '#3a3a4e' : '#2a2a3e'),
      borderColor: '#444444',
      borderWidth: 2,
      textColor: '#FFFFFF',
      fontSize: 18
    };
  }

  if (isCustomSkin) return getKeyStyle(keyState);

  const hasRtsColors = customColors.border || customColors.label ||
    customColors.keyColors || customColors.keyBorderColors || customColors.keyLabelColors;
  if (!hasRtsColors) return getKeyStyle(keyState);

  // RTS skin: per-key colour first, then the global, then the built-in default
  const keyLower = keyLabel.toLowerCase();
  const perKey = (map: Record<string, string> | undefined) => (map && map[keyLower]) || null;

  const keyColor = perKey(customColors.keyColors);

  let fillColor: KeyStyle['fillColor'];
  if (keyState === 'pressed') {
    // The global pressed colour is the colour skin's RGBA object, not a CSS string
    fillColor = perKey(customColors.keyPressedColors) || rgbaToCss(customColors.keyPressedColor) || '#6366f1';
  } else if (keyState === 'hover') {
    fillColor = perKey(customColors.keyHoverColors) || keyColor || '#3a3a4e';
  } else {
    fillColor = keyColor || '#2a2a3e';
  }

  return {
    fillColor,
    borderColor: perKey(customColors.keyBorderColors) || customColors.border || '#444444',
    borderWidth: customColors.keyBorderThickness !== undefined ? customColors.keyBorderThickness : 2,
    textColor: perKey(customColors.keyLabelColors) || customColors.label || '#FFFFFF',
    fontSize: (customColors.labelSize && customColors.labelSize > 0) ? customColors.labelSize : 18
  };
};

// A key drawn from its skin colours, fully opaque when pressed or hovered so the glow shows
const paintKey = (ctx: CanvasRenderingContext2D, {
  isPressed, isHovered, hitEffectGlow = null, skinData = null, keyOpacity = 1.0
}: KeyDrawState, keyLabel: string, labelX: number, labelY: number, addPath: (c: PathBuilder) => void, bounds: Bounds) => {
  const kind = skinKind(skinData);
  const { isDefaultSkin, isCustomSkin, customColors } = kind;
  const keyStyle = resolveKeyStyle(keyLabel, keyStateOf(isPressed, isHovered, isCustomSkin, customColors), isDefaultSkin, isCustomSkin, customColors);

  ctx.save();
  drawOuterGlow(ctx, keyGlow(isPressed, isHovered, hitEffectGlow, kind), addPath, bounds);
  ctx.globalAlpha = (isPressed || isHovered) ? 1.0 : keyOpacity;

  ctx.fillStyle = keyStyle.fillColor;
  ctx.strokeStyle = keyStyle.borderColor;
  ctx.lineWidth = keyStyle.borderWidth;
  ctx.beginPath();
  addPath(ctx);
  ctx.fill();
  if (keyStyle.borderWidth > 0) ctx.stroke();

  // The default skin always shows labels; custom colours follow the setting
  if (isDefaultSkin || getColorSkin().keyLabelEnabled) {
    ctx.fillStyle = keyStyle.textColor;
    ctx.font = getFont(keyStyle.fontSize);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(keyLabel, labelX, labelY);
  }

  ctx.restore();
};

export const drawKeyboardKeyWithSkin = (ctx: CanvasRenderingContext2D, options: KeyDrawOptions) => {
  const { keyLabel, x, y, size, isPressed, skinData = null, animationScale = 1.0 } = options;
  const keyImage = skinData?.getKeyImage?.(keyLabel, isPressed);
  if (keyImage?.image) {
    drawCustomKeyImage(ctx, keyImage, options);
    return;
  }
  const radius = (size * animationScale) / 2 - 1;
  const centerX = x + size / 2;
  const centerY = y + size / 2;
  paintKey(ctx, options, keyLabel, centerX, centerY,
    (c) => addShapePath(c, centerX, centerY, radius, false), keyShapeBounds(centerX, centerY, radius));
};

// Draws the image's centred square into a size x size box at (x, y)
const drawSquareCrop = (ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, size: number) => {
  const w = image.width || image.naturalWidth || 0;
  const h = image.height || image.naturalHeight || 0;
  if (w > 0 && h > 0) {
    const crop = Math.min(w, h);
    ctx.drawImage(image, (w - crop) / 2, (h - crop) / 2, crop, crop, x, y, size, size);
  } else if (isImageReady(image)) {
    ctx.drawImage(image, x, y, size, size);
  }
};

// A dedicated pressed-state image is drawn as it is, with no glow or press effects
const drawCustomKeyImage = (ctx: CanvasRenderingContext2D, { image, isPressedImage }: KeyImage, {
  x, y, size, isPressed, isHovered, hitEffectGlow = null, skinData,
  animationScale = 1.0, keyOpacity = 1.0
}: KeyDrawOptions) => {
  const kind = skinKind(skinData);
  const { isDefaultSkin, customColors } = kind;
  const effects = !isPressedImage;
  const radius = size / 2;
  const centerX = x + radius;
  const centerY = y + radius;

  ctx.save();
  if (effects) {
    // Halo OUTSIDE the key first, so a translucent key image isn't tinted by it
    drawOuterGlow(ctx, keyGlow(isPressed, isHovered, hitEffectGlow, kind),
      (c) => addShapePath(c, centerX, centerY, radius - 1, false), keyShapeBounds(centerX, centerY, radius - 1));
  }
  ctx.globalAlpha = (effects && (isPressed || isHovered)) ? 1.0 : keyOpacity;
  drawShape(ctx, centerX, centerY, radius - 1, false, false);
  ctx.clip();
  if (effects) {
    const scaledSize = size * animationScale;
    drawSquareCrop(ctx, image, centerX - scaledSize / 2, centerY - scaledSize / 2, scaledSize);
  } else {
    drawSquareCrop(ctx, image, x, y, size);
  }
  ctx.restore();

  ctx.save();
  const borderThickness = isDefaultSkin ? 2 : (getColorSkin().keyBorderThickness || 2);
  if (borderThickness > 0) {
    ctx.strokeStyle = customColors.border || '#444444';
    ctx.lineWidth = (effects && isPressed) ? Math.max(borderThickness, 3) : borderThickness;
    drawShape(ctx, centerX, centerY, radius - 1, true, false);
    if (effects && isPressed) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 1;
      drawShape(ctx, centerX, centerY, radius - 3, true, false);
    }
  }
  ctx.restore();
};

// Spacebar: a capsule with the same colours/labels as the regular keys
export const drawSpacebarKeyWithSkin = (ctx: CanvasRenderingContext2D, options: SpacebarDrawOptions) => {
  const { x, y, width, height, animationScale = 1.0 } = options;
  const drawWidth = width * animationScale;
  const drawHeight = height * animationScale;
  const drawX = x + (width - drawWidth) / 2;
  const drawY = y + (height - drawHeight) / 2;
  const cornerRadius = drawHeight * 0.4;

  const addCapsulePath = (c: PathBuilder) => {
    c.roundRect(drawX, drawY, drawWidth, drawHeight, cornerRadius);
  };

  paintKey(ctx, options, SPACEBAR_KEY, x + width / 2, y + height / 2,
    addCapsulePath, { x: drawX, y: drawY, w: drawWidth, h: drawHeight });
};
