import { isImageReady } from '../../../core/rendering/simpleCanvasSetup';

// `blurFactor` is the blur setting (0 to 3), at 20px of blur per 1
export const drawBackground = (
  ctx: CanvasRenderingContext2D | null, canvas: HTMLCanvasElement | null, backgroundImage: HTMLImageElement | null, blurFactor = 0
): void => {
  if (!ctx || !canvas) return;

  const width = canvas.offsetWidth;
  const height = canvas.offsetHeight;

  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(0, 0, width, height);

  if (backgroundImage && isImageReady(backgroundImage)) {
    const imgAspect = backgroundImage.width / backgroundImage.height;
    const canvasAspect = width / height;

    let drawWidth: number, drawHeight: number, drawX: number, drawY: number;

    if (imgAspect > canvasAspect) {
      drawHeight = height;
      drawWidth = height * imgAspect;
      drawX = (width - drawWidth) / 2;
      drawY = 0;
    } else {
      drawWidth = width;
      drawHeight = width / imgAspect;
      drawX = 0;
      drawY = (height - drawHeight) / 2;
    }

    const blurPx = blurFactor * 20;
    if (blurPx > 0) {
      ctx.filter = `blur(${blurPx}px)`;
    }

    ctx.drawImage(backgroundImage, drawX, drawY, drawWidth, drawHeight);

    if (blurPx > 0) {
      ctx.filter = 'none';
    }

    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.fillRect(0, 0, width, height);
  }
};
