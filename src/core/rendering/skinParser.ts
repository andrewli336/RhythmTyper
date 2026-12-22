import type { ColorSkin, RgbaColor, SnapColors } from '../../constants/defaultColorSkin';

type KeyColorMap = Record<string, string>;

// The colours a skin.json can set (hex strings), with other keys passed through
interface RtsSkinColors {
  border?: string;
  label?: string;
  labelSize?: number;
  approachCircle?: string;
  holdNote?: string;
  holdNoteActive?: string;
  holdNoteOpacity?: number;
  simultaneousNoteColor?: string;
  // Per-key colours, keyed by the lowercase key
  keyApproachCircles?: KeyColorMap;
  keyHoldNotes?: KeyColorMap;
  keyHoldNotesActive?: KeyColorMap;
  keyColors?: KeyColorMap;
  keyBorderColors?: KeyColorMap;
  keyLabelColors?: KeyColorMap;
  keyPressedColors?: KeyColorMap;
  keyHoverColors?: KeyColorMap;
}

// A skin's colours for drawing
// simultaneousNoteColor can come from both places: as hex from skin.json, or as RGBA from settings
export type SkinColors = Omit<Partial<ColorSkin>, 'simultaneousNoteColor'> &
  Omit<RtsSkinColors, 'simultaneousNoteColor'> & { simultaneousNoteColor?: string | RgbaColor };

// A judgment in skin.json: an image path, or a path with a scale
type RtsJudgmentEntry = string | { image: string; scale?: number };

// skin.json the way loadFromFile accepts it (with at least one field that does something)
export interface RtsSkinData {
  name?: string;
  creator?: string;
  description?: string;
  // key-{letter}, key-down-{letter}, key-all, key-down-all → an image path in the zip
  keys?: Record<string, string>;
  judgments?: Record<string, RtsJudgmentEntry>;
  sounds?: Record<string, string>;
  hitsounds?: Record<string, string>;
  colors?: RtsSkinColors;
  snapColoringEnabled?: boolean;
  snapColors?: Partial<SnapColors>;
}

interface DecodedImage {
  url: string;
  image: HTMLImageElement;
}

export interface JudgmentImage extends DecodedImage {
  scale: number;
}

export interface KeyImage extends DecodedImage {
  isPressedImage: boolean;
}

export type SkinType = 'default' | 'custom' | 'rts';

// SkinProvider's active skin (ui/shared/SkinProvider.tsx)
export interface ActiveSkin {
  type: SkinType;
  colors: SkinColors;
  parser: SkinParser | null;
  name: string;
}

// The parts of SkinProvider's context value (useSkin) that drawing reads
export interface SkinSource {
  activeSkin?: ActiveSkin;
  customColors?: SkinColors;
  getKeyImage?: (key: string, isPressed?: boolean) => KeyImage | null;
  getJudgmentImage?: (judgmentType: string) => JudgmentImage | null;
  getGameplayColors?: () => SkinColors | null;
  getSkinData?: () => { parser: SkinParser | null };
}

// Decodes a blob URL, or revokes it and returns null so one broken image only skips itself
export const decodeImageUrl = async (url: string): Promise<DecodedImage | null> => {
  const image = new Image();
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
      image.src = url;
    });
    return { url, image };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
};

export class SkinParser {
  skinData: RtsSkinData | null;
  // Keyed by the image's path in the zip
  images: Record<string, DecodedImage>;
  sounds: Record<string, string>;
  hitsounds: Record<string, string>;
  judgmentImages: Record<string, JudgmentImage>;

  constructor() {
    this.skinData = null;
    this.images = {};
    this.sounds = {};
    this.hitsounds = {};
    this.judgmentImages = {};
  }

  async loadFromFile(file: Blob): Promise<RtsSkinData> {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(await file.arrayBuffer());

    const skinJson = zip.file('skin.json');
    if (!skinJson) throw new Error('skin.json not found in .rts file');
    const data = JSON.parse(await skinJson.async('text')) as RtsSkinData;
    const { keys, judgments, sounds, hitsounds, colors } = data;
    if (!keys && !judgments && !sounds && !hitsounds && !colors) {
      throw new Error('Invalid skin data: skin must contain at least one of: keys, judgments, sounds, hitsounds, or colors');
    }
    this.skinData = data;

    // A missing or unreadable file only leaves out its own entry
    const blobUrl = async (path: string | null | undefined): Promise<string | null> => {
      const entry = path && zip.file(path);
      if (!entry) return null;
      try {
        return URL.createObjectURL(await entry.async('blob'));
      } catch (error) {
        console.error(error);
        return null;
      }
    };
    const image = async (path: string | null | undefined): Promise<DecodedImage | '' | null> => {
      const url = await blobUrl(path);
      return url && decodeImageUrl(url);
    };
    const fill = <V, T>(target: Record<string, T>, entries: Record<string, V> | undefined, load: (value: V) => Promise<T | '' | null>) => Promise.all(Object.entries(entries || {}).map(async ([name, value]) => {
      const loaded = await load(value);
      if (loaded) target[name] = loaded;
    }));

    const keyPaths = Object.fromEntries(Object.values(keys || {}).map((path) => [path, path]));
    await Promise.all([
      fill(this.images, keyPaths, image),
      fill(this.judgmentImages, judgments, async (judgment) => {
        const isPath = typeof judgment === 'string';
        const loaded = await image(isPath ? judgment : judgment.image);
        return loaded && { ...loaded, scale: (!isPath && judgment.scale) || 1.0 };
      }),
      fill(this.sounds, sounds, blobUrl),
      fill(this.hitsounds, hitsounds, blobUrl),
    ]);
    return data;
  }

  // Priority: key-down-{letter} (pressed), key-{letter}, key-down-all (pressed), key-all
  getKeyImage(key: string, isPressed = false): KeyImage | null {
    const keys: Record<string, string> = this.skinData?.keys || {};
    const letter = key.toLowerCase();
    const candidates: [string | false | undefined, boolean][] = [
      [isPressed && keys[`key-down-${letter}`], true],
      [keys[`key-${letter}`], false],
      [isPressed && keys['key-down-all'], true],
      [keys['key-all'], false],
    ];
    const [path, isPressedImage] = candidates.find(([path]) => path) || [];
    const image = path && this.images[path];
    return image ? { ...image, isPressedImage: isPressedImage! } : null;
  }

  getSoundUrl(soundName: string): string | null {
    return this.sounds[soundName] || null;
  }

  getColors(): RtsSkinColors {
    return this.skinData?.colors || {};
  }

  // Per-key colour only, where null falls through to the general colours
  getKeyApproachCircleColor(key: string): string | null {
    return this.getColors().keyApproachCircles?.[key.toLowerCase()] || null;
  }

  getJudgmentImage(judgmentType: string): JudgmentImage | null {
    return this.judgmentImages[judgmentType] || null;
  }

  getHitsoundUrl(hitsoundName: string): string | null {
    return this.hitsounds[hitsoundName] || this.sounds[hitsoundName] || null;
  }

  cleanup() {
    const urls = [
      ...Object.values(this.images).map(({ url }) => url),
      ...Object.values(this.judgmentImages).map(({ url }) => url),
      ...Object.values(this.sounds),
      ...Object.values(this.hitsounds),
    ];
    new Set(urls).forEach((url) => URL.revokeObjectURL(url));
    this.images = {};
    this.sounds = {};
    this.judgmentImages = {};
    this.hitsounds = {};
    this.skinData = null;
  }
}

export const defaultSkinColors: SkinColors = {
  border: '#888888',
  label: '#FFFFFF',
  labelSize: 16,
  approachCircle: '#3399FF',
  holdNote: '#FFA500',
  holdNoteActive: '#FF3333',
  holdNoteOpacity: 0.8,
  simultaneousNoteColor: '#FFD700',
  // Per-key approach circle colours (optional), e.g. 'a': '#FF0000'
  keyApproachCircles: {},
};
