// An uploaded .rts skin in SettingsManager's store, as data URLs in and blob URLs back out
import { SkinParser, decodeImageUrl } from "./skinParser";
import type { RtsSkinData } from "./skinParser";

// One uploaded skin as it's stored: the parser's files as base64 data URLs, keyed the same way the parser keys them
export interface StoredSkin {
  name: string;
  data: RtsSkinData | null;
  images: Record<string, string>;
  sounds: Record<string, string>;
  hitsounds: Record<string, string>;
  judgmentImages: Record<string, { image: string; scale: number }>;
}

const blobUrlToBase64 = async (blobUrl: string): Promise<string | null> => {
  try {
    const blob = await (await fetch(blobUrl)).blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      // readAsDataURL's result is a string
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch (error) {
    console.error(error);
    return null;
  }
};

const base64ToBlobUrl = (base64: string): string | null => {
  try {
    const [header, data] = base64.split(',');
    const mime = header.match(/:(.*?);/)?.[1] || 'application/octet-stream';
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    return URL.createObjectURL(new Blob([bytes], { type: mime }));
  } catch (error) {
    console.error(error);
    return null;
  }
};

const decodeStoredImage = async (base64: string) => {
  const url = base64ToBlobUrl(base64);
  return url && decodeImageUrl(url);
};

// Converts each entry, and leaves out any that fail
const mapEntries = async <V, T>(entries: Record<string, V> | null | undefined, convert: (value: V) => Promise<T | '' | null> | T | '' | null): Promise<Record<string, T>> => {
  const out: Record<string, T> = {};
  for (const [name, value] of Object.entries(entries || {})) {
    const converted = await convert(value);
    if (converted) out[name] = converted;
  }
  return out;
};

export const encodeSkin = async (name: string, parser: SkinParser): Promise<StoredSkin> => ({
  name,
  data: parser.skinData,
  images: await mapEntries(parser.images, ({ url }) => blobUrlToBase64(url)),
  sounds: await mapEntries(parser.sounds, blobUrlToBase64),
  hitsounds: await mapEntries(parser.hitsounds, blobUrlToBase64),
  judgmentImages: await mapEntries(parser.judgmentImages, async ({ url, scale }) => {
    const image = await blobUrlToBase64(url);
    return image && { image, scale };
  }),
});

export const restoreSkinParser = async (storedSkin: StoredSkin): Promise<SkinParser> => {
  const parser = new SkinParser();
  parser.skinData = storedSkin.data;
  parser.images = await mapEntries(storedSkin.images, decodeStoredImage);
  parser.sounds = await mapEntries(storedSkin.sounds, base64ToBlobUrl);
  parser.hitsounds = await mapEntries(storedSkin.hitsounds, base64ToBlobUrl);
  parser.judgmentImages = await mapEntries(storedSkin.judgmentImages, async ({ image, scale }) => {
    const decoded = await decodeStoredImage(image);
    return decoded && { ...decoded, scale };
  });
  return parser;
};
