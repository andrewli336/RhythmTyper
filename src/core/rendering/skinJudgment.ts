// Judgment popups drawn from a skin image (the caller handles the text fallback)
import { isImageReady } from './simpleCanvasSetup';
import type { SkinSource } from './skinParser';

export const drawJudgmentImageWithSkin = (
  ctx: CanvasRenderingContext2D, popup: { judgment: string }, centerX: number, centerY: number,
  opacity: number, skinData: SkinSource | null = null
): boolean => {
  const judgmentImage = skinData?.getJudgmentImage?.(popup.judgment);

  if (judgmentImage?.image) {
    const { image, scale: imageScale } = judgmentImage;
    if (!isImageReady(image)) return false;

    // 0.2 of the image as the base scale, times skin.json's imageScale
    const finalScale = 0.2 * (imageScale || 1.0);

    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.translate(centerX, centerY);
    ctx.scale(finalScale, finalScale);

    const width = image.width;
    const height = image.height;
    ctx.drawImage(image, -width/2, -height/2, width, height);

    ctx.restore();
    return true; // The image was drawn
  }

  return false; // No image, so use text
};
