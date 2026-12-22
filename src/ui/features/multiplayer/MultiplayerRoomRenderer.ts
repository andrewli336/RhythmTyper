import { s, sf } from '../../uiScaling';
import { getThemeColor } from '../../../core/rendering/themeColors';
import { drawText, drawButton } from '../selection/DrawingUtils';
import { drawRoundedRect } from '../../../core/rendering/canvasDrawing';
import { createElementRegistry } from './elementRegistry';
import { modLabel, sortMods } from '../../../core/systems/mods/modUtils';
import type { Room, RoomStatus } from '../../../core/services/multiplayer/roomData';
import type { RoomListPlayer } from '../../../hooks/multiplayer/useMultiplayerRoom';

// The host's right-click player menu
// Its items are canvas rects named ctx_<id>
export interface RoomContextMenu {
  x: number;
  y: number;
  items: { id: string; label: string; color?: string }[];
}

interface RoomRenderState {
  isHost: boolean;
  hasMap: boolean;
  room: Room | null;
  currentPlayer: RoomListPlayer | undefined;
  needsDownload: boolean;
  // Whether Download Map has somewhere to download from yet
  canDownload: boolean;
  downloadProgress: number | null;
  canStart: boolean;
  anyPlayerReady: boolean;
  anyPlayerPlaying: boolean;
  hoveredElement: string | null;
  status: RoomStatus | null;
  countdownSeconds: number;
  roomCode: string | null | undefined;
  contextMenu: RoomContextMenu | null;
  copiedRoomCode?: boolean;
  error?: string | null;
}

interface MapSection {
  hasMap: boolean;
  room: Room | null;
  isHost: boolean;
  hoveredElement: string | null;
  mapCardY: number;
  contentX: number;
  needsDownload: boolean;
}

type ActionsPanel = Pick<RoomRenderState,
  'status' | 'currentPlayer' | 'isHost' | 'hasMap' | 'needsDownload' | 'canDownload' | 'downloadProgress' | 'canStart' |
  'anyPlayerReady' | 'anyPlayerPlaying' | 'hoveredElement' | 'room'> & { contentX: number; startY?: number };

// The base layout sizes, scaled with s()
export const PANEL_TOP = 90;
const PANEL_GAP = 24;
const CARD_HEIGHT = 90;
export const CONTENT_WIDTH = 550;
export const PLAYERS_PANEL_WIDTH = 360;
export const PLAYERS_MAX_HEIGHT = 650;
const BUTTON_HEIGHT = 48;
const BUTTON_GAP = 10;
const SECTION_LABEL_SIZE = 13;

const registry = createElementRegistry();
const registerElement = registry.register;
export const getElementAtPosition = registry.getAt;

function drawSectionLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  drawText(ctx, text, x, y, sf(SECTION_LABEL_SIZE, undefined, '600'), getThemeColor('--text-dim'), 'left', 'top');
}

function drawMapSection(ctx: CanvasRenderingContext2D, { hasMap, room, isHost, hoveredElement, mapCardY, contentX, needsDownload }: MapSection): number {
  const x = contentX;
  let y = mapCardY;

  drawSectionLabel(ctx, 'MAP', x, y);
  y += s(24);

  if (hasMap) {
    // MapCardCanvas is an HTML overlay, so leave room for it
    y += s(CARD_HEIGHT) + s(18);

    const map = room?.map;
    if (map?.mods?.length) {
      const modsText = `Mods: ${sortMods(map.modNames || map.mods)
        .map(mod => modLabel(mod, map.modSettings)).join(', ')}`;
      drawText(ctx, modsText, x, y, sf(13), getThemeColor('--accent-primary-hover'), 'left', 'top');
      y += s(20);
    }

    if (isHost) {
      const btnW = s(160);
      const btnH = s(BUTTON_HEIGHT);
      const hovered = hoveredElement === 'changeMap';
      drawButton(ctx, x, y, btnW, btnH, 'Change Map', hovered, 'rgba(255, 255, 255, 0.08)');
      registerElement('changeMap', x, y, btnW, btnH);
      y += btnH + s(BUTTON_GAP);
    } else if ((room?.settings?.freeplay || room?.settings?.freemod) && !needsDownload) {
      const freeplay = !!room.settings.freeplay;
      const freemod = !!room.settings.freemod;
      const label = freeplay && freemod ? 'Select Difficulty and Mods' : freeplay ? 'Select Difficulty' : 'Select Mods';
      const btnW = s(freeplay && freemod ? 240 : 180);
      const btnH = s(BUTTON_HEIGHT);
      const hovered = hoveredElement === 'selectDifficulty';
      drawButton(ctx, x, y, btnW, btnH, label, hovered, 'rgba(255, 255, 255, 0.08)');
      registerElement('selectDifficulty', x, y, btnW, btnH);
      y += btnH + s(BUTTON_GAP);
    }
  } else {
    if (isHost) {
      const btnW = s(160);
      const btnH = s(BUTTON_HEIGHT);
      const hovered = hoveredElement === 'selectMap';
      drawButton(ctx, x, y, btnW, btnH, 'Select Map', hovered);
      registerElement('selectMap', x, y, btnW, btnH);
      y += btnH;
    } else {
      drawText(ctx, 'Waiting for host to select a map...', x, y, sf(14), getThemeColor('--text-dim'), 'left', 'top');
      y += s(20);
    }
  }

  return y + s(PANEL_GAP);
}

function drawActionsPanel(ctx: CanvasRenderingContext2D, {
  status, currentPlayer, isHost, hasMap,
  needsDownload, canDownload, downloadProgress, canStart, anyPlayerReady, anyPlayerPlaying,
  hoveredElement, contentX, room, startY
}: ActionsPanel): number {
  const x = contentX;
  let y = startY || s(350);
  const btnW = s(CONTENT_WIDTH);
  const btnH = s(BUTTON_HEIGHT);

  // A full-width button, dimmed and unclickable while disabled
  const drawGatedButton = (id: string, text: string, bg: string, disabled: boolean) => {
    if (disabled) ctx.globalAlpha = 0.4;
    drawButton(ctx, x, y, btnW, btnH, text, hoveredElement === id && !disabled, bg);
    if (disabled) ctx.globalAlpha = 1.0;
    else registerElement(id, x, y, btnW, btnH);
    y += btnH + s(BUTTON_GAP);
  };

  if (status === 'waiting') {
    if (needsDownload) {
      if (downloadProgress !== null) {
        drawButton(ctx, x, y, btnW, btnH, `Downloading... ${Math.round(downloadProgress)}%`, false, getThemeColor('--accent-primary'));
        y += btnH + s(BUTTON_GAP);
      } else {
        // Greyed out until the map's download link has loaded
        drawGatedButton('download', 'Download Map', getThemeColor('--accent-primary'), !canDownload);
      }
    } else {
      const isReady = currentPlayer?.ready;
      drawGatedButton('ready', !hasMap ? 'Waiting for map...' : isReady ? 'Unready' : 'Ready',
        isReady ? getThemeColor('--accent-primary') : 'rgba(255, 255, 255, 0.08)', !hasMap);
    }
  }

  if (isHost && status === 'waiting') {
    drawGatedButton('start', !hasMap ? 'Select a map first' : !anyPlayerReady ? 'Waiting for players...' : anyPlayerPlaying ? 'Players still playing...' : 'Start Game',
      getThemeColor('--accent-primary'), !canStart);

    const hovered = hoveredElement === 'roomName';
    drawButton(ctx, x, y, btnW, btnH, 'Rename Room', hovered, 'rgba(255, 255, 255, 0.08)');
    registerElement('roomName', x, y, btnW, btnH);
    y += btnH + s(BUTTON_GAP);
  }

  {
    const hovered = hoveredElement === 'leave';
    const text = isHost ? 'Close Room' : 'Leave Room';
    const bg = 'transparent';
    const stroke = 'rgba(239, 68, 68, 0.3)';
    drawRoundedRect(ctx, x, y, btnW, btnH, s(8), bg, hovered ? '#ef4444' : stroke);
    drawText(ctx, text, x + btnW / 2, y + btnH / 2, sf(14), '#ef4444', 'center', 'middle');
    registerElement('leave', x, y, btnW, btnH);
    y += btnH + s(BUTTON_GAP);
  }

  // Everyone can see these, but only the host can toggle them
  if (status === 'waiting') {
    const drawCheckbox = (label: string, elementId: string, enabled: boolean, xOffset = 0): void => {
      const cx = x + xOffset;
      const checkSize = s(18);
      const checkY = y + (s(20) - checkSize) / 2;
      const hovered = isHost && hoveredElement === elementId;

      if (!isHost) ctx.globalAlpha = 0.4;
      const checkBg = enabled ? getThemeColor('--accent-primary') : 'rgba(255, 255, 255, 0.08)';
      const checkStroke = enabled ? getThemeColor('--accent-primary') : 'rgba(255, 255, 255, 0.2)';
      drawRoundedRect(ctx, cx, checkY, checkSize, checkSize, s(4), checkBg, hovered ? getThemeColor('--accent-primary') : checkStroke);
      if (enabled) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx + checkSize * 0.25, checkY + checkSize * 0.5);
        ctx.lineTo(cx + checkSize * 0.45, checkY + checkSize * 0.7);
        ctx.lineTo(cx + checkSize * 0.75, checkY + checkSize * 0.3);
        ctx.stroke();
      }

      drawText(ctx, label, cx + checkSize + s(8), checkY + checkSize / 2, sf(14), hovered ? getThemeColor('--text-primary') : getThemeColor('--text-secondary'), 'left', 'middle');
      if (!isHost) ctx.globalAlpha = 1.0;
      if (isHost) {
        registerElement(elementId, cx, checkY, checkSize + s(8) + s(160), checkSize);
      }
      y += s(28);
    };

    drawCheckbox('Enable Freeplay', 'freeplayToggle', !!room?.settings?.freeplay);
    drawCheckbox('Enable Freemod', 'freemodToggle', !!room?.settings?.freemod);
    if (room?.settings?.freemod) {
      drawCheckbox('Allow Speed Changing Mods', 'allowSpeedModsToggle', !!room?.settings?.allowSpeedMods, s(24));
    }
    drawCheckbox('Enable ScoreV2', 'scoreV2Toggle', !!room?.settings?.scoreV2);
  }

  return y;
}

function drawCountdownOverlay(ctx: CanvasRenderingContext2D, countdownSeconds: number, width: number, height: number): void {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
  ctx.fillRect(0, 0, width, height);
  drawText(ctx, String(countdownSeconds), width / 2, height / 2, sf(96, undefined, '800'), '#ffffff', 'center', 'middle');
}

function drawClosedOverlay(ctx: CanvasRenderingContext2D, hoveredElement: string | null, width: number, height: number, errorMessage: string | null | undefined): void {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
  ctx.fillRect(0, 0, width, height);

  const message = errorMessage || 'Room has been closed';
  drawText(ctx, message, width / 2, height / 2 - s(30), sf(20), getThemeColor('--text-primary'), 'center', 'middle');

  const btnW = s(140);
  const btnH = s(BUTTON_HEIGHT);
  const btnX = width / 2 - btnW / 2;
  const btnY = height / 2 + s(10);
  const hovered = hoveredElement === 'closedBack';
  drawButton(ctx, btnX, btnY, btnW, btnH, 'Back', hovered, 'rgba(255, 255, 255, 0.08)');
  registerElement('closedBack', btnX, btnY, btnW, btnH);
}

function drawContextMenu(ctx: CanvasRenderingContext2D, contextMenu: RoomContextMenu | null, hoveredElement: string | null): void {
  if (!contextMenu) return;
  const { x, y, items } = contextMenu;
  const itemH = s(38);
  const padX = s(14);
  const menuW = s(150);
  const menuH = items.length * itemH;
  const radius = s(6);

  drawRoundedRect(ctx, x, y, menuW, menuH, radius, 'rgba(30, 30, 40, 0.95)', getThemeColor('--border-subtle'));

  items.forEach((item, i) => {
    const itemY = y + i * itemH;
    const itemId = `ctx_${item.id}`;
    const hovered = hoveredElement === itemId;

    if (hovered) {
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(x, itemY, menuW, itemH);
    }

    const color = item.color || getThemeColor('--text-primary');
    drawText(ctx, item.label, x + padX, itemY + itemH / 2, sf(13), color, 'left', 'middle');
    registerElement(itemId, x, itemY, menuW, itemH);
  });
}

export function getContentX(canvasWidth: number): number {
  return Math.round((canvasWidth - s(CONTENT_WIDTH)) / 2);
}

export function getPlayersX(): number {
  return s(30);
}

export function renderRoom(ctx: CanvasRenderingContext2D | null, width: number, height: number, state: RoomRenderState): void {
  if (!ctx) return;

  registry.reset();

  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = getThemeColor('--bg-pure') || '#0a0a0f';
  ctx.fillRect(0, 0, width, height);

  const {
    isHost, hasMap, room, currentPlayer,
    needsDownload, canDownload, downloadProgress, canStart, anyPlayerReady, anyPlayerPlaying,
    hoveredElement, status, countdownSeconds, roomCode, contextMenu
  } = state;

  const contentX = getContentX(width);

  const codeY = s(PANEL_TOP);
  const rightX = width - s(30);
  drawText(ctx, 'ROOM CODE', rightX, codeY, sf(SECTION_LABEL_SIZE, undefined, '600'), getThemeColor('--text-dim'), 'right', 'top');
  const codeFont = sf(22, undefined, '700');
  const codeText = roomCode || '';
  const codeColor = hoveredElement === 'roomCode' ? getThemeColor('--accent-primary') : getThemeColor('--text-primary');
  drawText(ctx, codeText, rightX, codeY + s(18), codeFont, codeColor, 'right', 'top');
  if (codeText) {
    ctx.font = codeFont;
    const codeW = ctx.measureText(codeText).width;
    const codeH = s(28);
    registerElement('roomCode', rightX - codeW, codeY + s(18), codeW, codeH);
  }
  if (state.copiedRoomCode) {
    drawText(ctx, 'Copied!', rightX, codeY + s(46), sf(13), '#22c55e', 'right', 'top');
  }

  // The players panel is an HTML overlay
  const mapY = codeY;
  const afterMap = drawMapSection(ctx, { hasMap, room, isHost, hoveredElement, mapCardY: mapY, contentX, needsDownload });

  drawActionsPanel(ctx, {
    status, currentPlayer, isHost, hasMap,
    needsDownload, canDownload, downloadProgress, canStart, anyPlayerReady, anyPlayerPlaying,
    hoveredElement, startY: afterMap, contentX, room
  });

  drawContextMenu(ctx, contextMenu, hoveredElement);

  if (status === 'countdown' && countdownSeconds > 0) {
    drawCountdownOverlay(ctx, countdownSeconds, width, height);
  }

  if (status === 'closed') {
    drawClosedOverlay(ctx, hoveredElement, width, height, state.error);
  }
}
