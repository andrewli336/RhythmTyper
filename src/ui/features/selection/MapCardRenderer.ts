// One list row: a mapset card, with difficulty bars when it's selected, or a card for
// one difficulty

import { drawText, drawStarRatingPill, drawStatusPill, drawVideoPill, drawKeyModePill, statusPillHeight, measureTextWidth } from './DrawingUtils';
import { keyCountOf, keyModeGroups } from '../../../core/systems/maps/keyMode';
import { s, sf, getDifficultyHeight } from '../../uiScaling';
import { UI_FONT } from '../../../constants/fonts';
import { drawRoundedRect } from '../../../core/rendering/canvasDrawing';
import { getThemeColor } from '../../../core/rendering/themeColors';
import { getDifficultyColor } from '../../../core/rendering/canvasStars';
import { isImageReady } from '../../../core/rendering/simpleCanvasSetup';
import { getModdedStarRating } from '../../../core/systems/maps/starRatingHelpers';
import { liveRunMods } from '../../../core/play/liveMods';
import { isRateModified } from '../../../core/systems/mods/runMods';
import { starPillOptions } from './panelChrome';
import type { ModDefinition } from '../../../core/systems/mods/modsSystem';
import type { HoverTarget } from './hitTest';
import type { KeyModeSource } from '../../../core/systems/maps/keyMode';
import type { DifficultyRatings } from '../../../core/systems/maps/difficultyRatings';

type ActiveMods = readonly (ModDefinition | undefined)[];

// What a card needs from a difficulty
interface CardDifficulty extends KeyModeSource, DifficultyRatings {
  name?: string;
  diffId?: string;
  mapper?: string;
}

// A song select list row (ListEntry) or any map MapCardCanvas draws
export interface CardMap {
  mapsetId?: string;
  songName?: string;
  artistName?: string;
  mapper?: string;
  status?: string;
  hasVideo?: boolean;
  backgroundImage?: HTMLImageElement | null;
  difficulties?: CardDifficulty[];
  _isDifficultyEntry?: boolean;
  _selectedDifficulty?: CardDifficulty;
}

export interface MapCardDeps {
  ctx: CanvasRenderingContext2D | null;
  hoveredElement: HoverTarget | null;
  selectedDifficulty: number;
  activeMods: ActiveMods;
  blurFactor: number;
}

export type DrawMapCard = (
  x: number, y: number, width: number, height: number, map: CardMap, index: number, isSelected?: boolean
) => void;

// The stars a difficulty shows with these mods
// Custom OD is set for each difficulty separately
const starsOf = (diff: CardDifficulty, map: CardMap, activeMods: ActiveMods) =>
  getModdedStarRating(diff, map, liveRunMods(diff, { activeMods }));
const rateModified = (activeMods: ActiveMods) => isRateModified(liveRunMods(null, { activeMods }));

const mapperTextOf = (diff: CardDifficulty, map: CardMap) =>
  `mapped by ${diff.mapper || map.mapper || 'Unknown'}`;

const cardPath = (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) => {
  ctx.beginPath();
  const radius = s(8);
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width, y);
  ctx.lineTo(x + width, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
};

const drawCardArt = (ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, width: number, height: number, blurFactor: number) => {
  const cardAspect = width / height;
  const imgAspect = image.width / image.height;

  let sourceX = 0, sourceY = 0, sourceWidth = image.width, sourceHeight = image.height;

  if (imgAspect > cardAspect) {
    sourceWidth = image.height * cardAspect;
    sourceX = (image.width - sourceWidth) / 2;
  } else {
    sourceHeight = image.width / cardAspect;
    sourceY = (image.height - sourceHeight) / 2;
  }

  // A factor of 1 is a 10px blur for thumbnails, which is half of what the background uses
  const blurPx = blurFactor * 10;
  if (blurPx > 0) {
    ctx.filter = `blur(${blurPx}px)`;
  }

  ctx.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);

  if (blurPx > 0) {
    ctx.filter = 'none';
  }

  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.fillRect(x, y, width, height);

  const gradient = ctx.createLinearGradient(x, y, x + width * 0.6, y);
  gradient.addColorStop(0, 'rgba(0, 0, 0, 0.9)');
  gradient.addColorStop(0.6, 'rgba(0, 0, 0, 0.3)');
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, width, height);
};

const drawCardBackground = (ctx: CanvasRenderingContext2D, { map, x, y, width, height, isSelected, isHovered, blurFactor }: {
  map: CardMap; x: number; y: number; width: number; height: number; isSelected: boolean; isHovered: boolean; blurFactor: number;
}) => {
  ctx.save();
  cardPath(ctx, x, y, width, height);
  ctx.clip();

  if (map.backgroundImage && isImageReady(map.backgroundImage)) {
    drawCardArt(ctx, map.backgroundImage, x, y, width, height, blurFactor);
  } else {
    let bgColor = 'rgba(255, 255, 255, 0.05)';
    if (isSelected) {
      bgColor = getThemeColor('--border-accent');
    } else if (isHovered) {
      bgColor = 'rgba(255, 255, 255, 0.1)';
    }
    ctx.fillStyle = bgColor;
    ctx.fillRect(x, y, width, height);
  }

  let strokeColor = 'rgba(255, 255, 255, 0.1)';
  if (isSelected) {
    strokeColor = getThemeColor('--accent-primary');
    ctx.lineWidth = 2;
  } else if (isHovered) {
    strokeColor = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 1;
  } else {
    ctx.lineWidth = 1;
  }

  ctx.strokeStyle = strokeColor;
  ctx.stroke();

  ctx.restore();
};

// y is the top of a row that's rowHeight tall, and the pips sit centred in it
const drawPipRun = (
  ctx: CanvasRenderingContext2D, difficulties: readonly CardDifficulty[], map: CardMap, activeMods: ActiveMods,
  startX: number, y: number, rowHeight: number
): number => {
  const pillWidth = s(5);
  const pillHeight = s(18);
  const pillGap = s(4);
  let pillX = startX;
  y += Math.round((rowHeight - pillHeight) / 2);

  difficulties.forEach((diff) => {
    const stars = starsOf(diff, map, activeMods);

    ctx.save();
    ctx.fillStyle = getDifficultyColor(stars);
    ctx.beginPath();
    ctx.roundRect(pillX, y, pillWidth, pillHeight, pillWidth / 2);
    ctx.fill();
    ctx.restore();

    pillX += pillWidth + pillGap;
  });
  return pillX;
};

// One pip per difficulty
// Unless every difficulty is 30K, they're grouped under "30K" and "40K" capsules as tall as
// the status pill
const drawDifficultyPips = (ctx: CanvasRenderingContext2D, map: CardMap, activeMods: ActiveMods, startX: number, y: number, rowHeight: number) => {
  const groups = keyModeGroups(map.difficulties);
  if (!groups) {
    drawPipRun(ctx, map.difficulties!, map, activeMods, startX, y, rowHeight);
    return;
  }
  let x = startX;
  for (const group of groups) {
    x += drawKeyModePill(ctx, x, y, group.keyCount, { heightPx: rowHeight }) + s(5);
    x = drawPipRun(ctx, group.difficulties, map, activeMods, x, y, rowHeight) + s(6);
  }
};

const difficultyBarStyle = (diffColor: string, isSelectedDiff: boolean, diffHovered: boolean): { bg: string; border: string; borderWidth: number } => {
  if (isSelectedDiff && diffHovered) {
    return { bg: diffColor + 'D0', border: getThemeColor('--accent-primary'), borderWidth: 2 }; // 82% opacity
  }
  if (isSelectedDiff) {
    return { bg: diffColor + 'B0', border: getThemeColor('--accent-primary'), borderWidth: 1.5 }; // 70%
  }
  if (diffHovered) {
    return { bg: diffColor + '60', border: diffColor + 'CC', borderWidth: 1 }; // 38%
  }
  return { bg: diffColor + '40', border: diffColor + '80', borderWidth: 1 }; // 25%
};

const drawDifficultyBars = (ctx: CanvasRenderingContext2D, { map, index, x, y, width, height, hoveredElement, selectedDifficulty, activeMods }: {
  map: CardMap; index: number; x: number; y: number; width: number; height: number;
  hoveredElement: HoverTarget | null; selectedDifficulty: number; activeMods: ActiveMods;
}) => {
  const isModified = rateModified(activeMods);
  const showKeyModes = !!keyModeGroups(map.difficulties);
  // Always right below the card, even if the card is partly scrolled out of view
  let diffY = y + height;
  map.difficulties!.forEach((diff, diffIndex) => {
    const diffHovered = hoveredElement === `difficulty-${index}-${diffIndex}`;
    const stars = starsOf(diff, map, activeMods);
    const diffColor = getDifficultyColor(stars);
    const isSelectedDiff = diffIndex === selectedDifficulty;
    const { bg, border, borderWidth } = difficultyBarStyle(diffColor, isSelectedDiff, diffHovered);

    ctx.save();
    if (isSelectedDiff) {
      ctx.shadowColor = diffColor;
      ctx.shadowBlur = s(10);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    }
    ctx.lineWidth = borderWidth;
    // The layout's row height from listRows, so each bar is drawn where it's clicked
    const diffBarHeight = getDifficultyHeight();
    drawRoundedRect(ctx, x, diffY, width, diffBarHeight, s(6), bg, border);
    ctx.restore();

    const diffName = diff.name || `Difficulty ${diffIndex + 1}`;

    const textTopOffset = Math.round(diffBarHeight * 0.27);
    const pillTopOffset = Math.round(diffBarHeight * 0.62);

    const nameFont = sf(14, UI_FONT, 'bold');
    drawText(ctx, diffName, x + s(15), diffY + textTopOffset, nameFont, '#ffffff', 'left', 'middle');
    const diffNameWidth = measureTextWidth(ctx, diffName, nameFont);
    drawText(ctx, mapperTextOf(diff, map), x + s(15) + diffNameWidth + s(10), diffY + textTopOffset, sf(11), 'rgba(255, 255, 255, 0.7)', 'left', 'middle');

    const { width: starWidth, height: starHeight } =
      drawStarRatingPill(ctx, x + s(15), diffY + pillTopOffset, stars, starPillOptions(isModified));
    if (showKeyModes) {
      drawKeyModePill(ctx, x + s(15) + starWidth + s(6), diffY + pillTopOffset - starHeight / 2,
        keyCountOf(diff), { heightPx: starHeight });
    }

    diffY += diffBarHeight;
  });
};

export const createDrawMapCard = (deps: MapCardDeps): DrawMapCard => {
  const { ctx, hoveredElement, selectedDifficulty, activeMods, blurFactor } = deps;

  return (x, y, width, height, map, index, isSelected = false) => {
    if (!ctx) return;
    const isHovered = hoveredElement === `map-${index}`;
    const isDifficultyCard = map._isDifficultyEntry;

    drawCardBackground(ctx, { map, x, y, width, height, isSelected, isHovered, blurFactor });

    const contentX = x + s(25);
    const centerY = isDifficultyCard ? y + height / 2 - s(13) : y + height / 2 - s(2);

    const songName = map.songName || 'Unknown Song';
    const titleFont = sf(18, UI_FONT, 'bold');
    const titleWidth = measureTextWidth(ctx, songName, titleFont);

    drawText(ctx, songName, contentX, centerY - s(25), titleFont, '#ffffff');

    const hasVideo = !!map.hasVideo;
    if (hasVideo) {
      drawVideoPill(ctx, contentX + titleWidth + s(10),
        centerY - s(25) + (isDifficultyCard ? s(3) : s(1)));
    }
    // A difficulty card's key mode goes next to the title, or next to its stars when VIDEO is there
    const showKeyMode = isDifficultyCard && !!keyModeGroups(map.difficulties);
    if (showKeyMode && !hasVideo) {
      drawKeyModePill(ctx, contentX + titleWidth + s(10), centerY - s(25) + s(1),
        keyCountOf(map._selectedDifficulty));
    }

    drawText(ctx, `by ${map.artistName || 'Unknown Artist'}`, contentX, centerY - s(5), sf(15), '#dddddd');

    const statusX = contentX;
    const statusY = centerY + s(12);
    const statusWidth = drawStatusPill(ctx, statusX, statusY, map.status);

    if (isDifficultyCard) {
      // The difficulty's name and mapper go next to the status pill, with its stars underneath
      const diff = map._selectedDifficulty!;
      const stars = starsOf(diff, map, activeMods);

      const diffName = diff.name || 'Unknown Difficulty';
      const diffNameX = statusX + statusWidth + s(8);
      const nameFont = sf(13, UI_FONT, 'bold');
      drawText(ctx, diffName, diffNameX, statusY + s(11), nameFont, '#ffffff', 'left', 'middle');
      const diffNameWidth = measureTextWidth(ctx, diffName, nameFont);
      drawText(ctx, mapperTextOf(diff, map), diffNameX + diffNameWidth + s(8), statusY + s(11), sf(11), 'rgba(255, 255, 255, 0.7)', 'left', 'middle');

      const { width: starWidth, height: starHeight } = drawStarRatingPill(ctx, statusX, statusY + s(34), stars,
        starPillOptions(rateModified(activeMods)));
      if (showKeyMode && hasVideo) {
        drawKeyModePill(ctx, statusX + starWidth + s(6), statusY + s(34) - starHeight / 2,
          keyCountOf(diff), { heightPx: starHeight });
      }
    } else if (map.difficulties?.length) {
      drawDifficultyPips(ctx, map, activeMods, statusX + statusWidth + s(8), statusY, statusPillHeight());
    }

    if (isSelected && map.difficulties?.length && !isDifficultyCard) {
      drawDifficultyBars(ctx, { map, index, x, y, width, height, hoveredElement, selectedDifficulty, activeMods });
    }
  };
};
