import { CANVAS_WIDTH, CANVAS_HEIGHT } from '../../constants/uiConstants';

// What setupSimpleCanvas stores on the context for the game transform at draw time
export type GameCanvasContext = CanvasRenderingContext2D & {
  _isFullscreen: boolean;
  _canvasWidth: number;
  _canvasHeight: number;
};

interface GameTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export const isImageReady = (image: HTMLImageElement | null | undefined): image is HTMLImageElement =>
  !!image && image.complete && image.naturalWidth > 0;

// Sizes the canvas's pixels to the screen's resolution
// The `|| 1` keeps it drawing in a browser without devicePixelRatio
export const sizeCanvas = (canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D => {
  const dpr = window.devicePixelRatio || 1;

  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = width + 'px';
  canvas.style.height = height + 'px';

  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.scale(dpr, dpr);

  return ctx;
};

export const setupSimpleCanvas = (canvas: HTMLCanvasElement, isFullscreen: boolean): GameCanvasContext => {
  const ctx = sizeCanvas(canvas, window.innerWidth, window.innerHeight) as GameCanvasContext;

  if (isFullscreen) {
    canvas.style.position = 'fixed';
    canvas.style.left = '0';
    canvas.style.top = '0';
  } else {
    canvas.style.position = 'relative';
  }

  ctx._isFullscreen = isFullscreen;
  ctx._canvasWidth = window.innerWidth;
  ctx._canvasHeight = window.innerHeight;

  return ctx;
};

// Cover-fit (fills the canvas and crops the longer side), for images and videos
const drawFullCover = (ctx: GameCanvasContext, source: CanvasImageSource, sourceW: number, sourceH: number, opacity: number, blur = false) => {
  ctx.save();

  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.globalAlpha = opacity;
  if (blur) ctx.filter = 'blur(15px)';

  const targetWidth = ctx._canvasWidth;
  const targetHeight = ctx._canvasHeight;

  const imgAspect = sourceW / sourceH;
  const targetAspect = targetWidth / targetHeight;

  let drawWidth: number, drawHeight: number, drawX: number, drawY: number;

  if (imgAspect > targetAspect) {
    drawHeight = targetHeight;
    drawWidth = drawHeight * imgAspect;
    drawX = (targetWidth - drawWidth) / 2;
    drawY = 0;
  } else {
    drawWidth = targetWidth;
    drawHeight = drawWidth / imgAspect;
    drawX = 0;
    drawY = (targetHeight - drawHeight) / 2;
  }

  ctx.drawImage(source, drawX, drawY, drawWidth, drawHeight);
  ctx.restore();
};

export const drawFullBackground = (ctx: GameCanvasContext, image: HTMLImageElement | null | undefined, opacity = 1, blur = false) => {
  if (!isImageReady(image)) return;
  drawFullCover(ctx, image, image.width, image.height, opacity, blur);
};

// The 1920x1080 game space, fitted and centred in the canvas
// Drawing and click checks share it, so a click always lands on what's drawn
const gameTransform = (width: number, height: number): GameTransform => {
  const scale = Math.min(width / CANVAS_WIDTH, height / CANVAS_HEIGHT);

  return {
    scale,
    offsetX: (width - CANVAS_WIDTH * scale) / 2,
    offsetY: (height - CANVAS_HEIGHT * scale) / 2
  };
};

export const applyGameTransform = (ctx: GameCanvasContext) => {
  const { scale, offsetX, offsetY } = gameTransform(ctx._canvasWidth, ctx._canvasHeight);

  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);
};

export const drawFullVideo = (ctx: GameCanvasContext, video: HTMLVideoElement | null | undefined, opacity = 1) => {
  if (!video || video.readyState < 1 || !video.videoWidth || !video.videoHeight) return;
  drawFullCover(ctx, video, video.videoWidth, video.videoHeight, opacity);
};

export const getGameCoords = (event: { clientX: number; clientY: number }, canvas: HTMLCanvasElement): { x: number; y: number } => {
  const rect = canvas.getBoundingClientRect();
  const { scale, offsetX, offsetY } = gameTransform(rect.width, rect.height);

  return {
    x: (event.clientX - rect.left - offsetX) / scale,
    y: (event.clientY - rect.top - offsetY) / scale
  };
};
export const getMouseGameCoordinates = (event: { clientX: number; clientY: number }, canvas: HTMLCanvasElement) => {
  const { x, y } = getGameCoords(event, canvas);
  return { mouseX: x, mouseY: y };
};
