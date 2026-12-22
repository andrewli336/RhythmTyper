// Score details modal layout, shared by click checks and drawing

import { getFont } from '../../constants/fonts';
import { s } from '../uiScaling';
import { isInsideElement } from '../../core/rendering/canvasUtility';

interface Dimensions {
  width: number;
  height: number;
}

interface ButtonRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ModalButton = 'close' | 'replay';

// The score fields the username line uses
interface UsernameSource {
  player?: string | null;
  userId?: string | null;
}

export const getModalRect = (dimensions: Dimensions) => {
  const modalWidth = s(500);
  const modalHeight = s(650);
  return {
    modalWidth,
    modalHeight,
    modalX: (dimensions.width - modalWidth) / 2,
    modalY: (dimensions.height - modalHeight) / 2
  };
};

// The row of buttons at the bottom, as {name: rect}: just Close, or Close and View replay
export const getButtonLayout = (dimensions: Dimensions, hasReplay: boolean): Partial<Record<ModalButton, ButtonRect>> & { close: ButtonRect } => {
  const { modalY } = getModalRect(dimensions);
  const centerX = dimensions.width / 2;
  const y = modalY + s(550);
  const height = s(45);
  const width = s(150);
  const buttonSpacing = s(20);
  const rect = (x: number): ButtonRect => ({ x, y, width, height });

  if (!hasReplay) return { close: rect(centerX - width / 2) };
  return {
    close: rect(centerX - width - buttonSpacing / 2),
    replay: rect(centerX + buttonSpacing / 2)
  };
};

// The download replay icon in the modal's top right corner
export const getExportIconRect = (dimensions: Dimensions) => {
  const { modalX, modalY, modalWidth } = getModalRect(dimensions);
  const size = s(30);
  return { x: modalX + modalWidth - size - s(15), y: modalY + s(15), size, width: size, height: size };
};

// The username line: where it's drawn, and the clickable box around the text
export const getUsernameLine = (ctx: CanvasRenderingContext2D, dimensions: Dimensions, score: UsernameSource) => {
  const { modalY } = getModalRect(dimensions);
  const text = score.player || 'Unknown Player';
  const fontSize = s(20);

  ctx.save();
  ctx.font = getFont(fontSize, 'bold');
  const width = ctx.measureText(text).width;
  ctx.restore();

  const baselineY = modalY + s(260);
  const underlineY = modalY + s(265);
  const x = (dimensions.width - width) / 2;
  const padX = s(10);

  return {
    text, width, x, baselineY, underlineY, fontSize,
    centerX: dimensions.width / 2,
    hit: {
      x: x - padX,
      y: baselineY - fontSize,
      width: width + padX * 2,
      height: (underlineY - baselineY) + fontSize + s(4)
    }
  };
};

export const onUsername = (
  ctx: CanvasRenderingContext2D, dimensions: Dimensions, score: UsernameSource,
  onNavigateToProfile: unknown, x: number, y: number,
): boolean =>
  Boolean(onNavigateToProfile) && Boolean(score.userId) &&
  isInsideElement({ x, y }, getUsernameLine(ctx, dimensions, score).hit);

// Which control a point is on: one of the bottom buttons, the download replay icon, or null
export function buttonAt(point: { x: number; y: number }, dimensions: Dimensions, canView: boolean, canExport: boolean): ModalButton | 'export' | null {
  if (canExport && isInsideElement(point, getExportIconRect(dimensions))) return 'export';
  for (const [name, buttonRect] of Object.entries(getButtonLayout(dimensions, canView))) {
    if (isInsideElement(point, buttonRect)) return name as ModalButton;
  }
  return null;
}
