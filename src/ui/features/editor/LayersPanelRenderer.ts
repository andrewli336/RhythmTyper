// The Compose tab's Layers panel
// Drawing and hit-testing both use computeLayersPanelLayout(), so they agree

import { drawText, drawRoundedRect } from '../../../core/rendering/canvasDrawing';
import { truncateText } from '../../../core/rendering/textFit';
import { drawIcon } from '../../../core/rendering/canvasIcons';
import { getCanvasColors } from '../../../core/rendering/themeColors';
import { getFont } from '../../../constants/fonts';
import { EDITOR_LAYOUT } from '../../../constants/uiConstants';
import { getNoteLayer } from '../../../core/systems/editor/compose/layerHelpers';
import { isInsideElement } from '../../../core/rendering/canvasUtility';
import type { Rect } from '../../../constants/ui/editorElements';
import type { IconName } from '../../../lib/icons/iconMap';
import type { Layered } from '../../../core/systems/editor/compose/layerHelpers';
import type { Layer } from '../../../types/notes';

type LayerTool = 'new' | 'delete' | 'rename' | 'selectAll' | 'move';

// A missing toolbar button counts as enabled
export type LayerToolEnabled = Partial<Record<LayerTool, boolean>>;

// A row being dragged somewhere else, with its index and the gap it would drop into
// See useLayerReorder
export interface LayerDragFeedback {
  fromIndex: number;
  overIndex: number;
  dragging: boolean;
}

interface LayersPanelState {
  layers?: readonly Layer[];
  activeLayerId?: string;
  hiddenLayerIds?: ReadonlySet<string>;
  collapsed?: boolean;
  memberCounts?: Record<string, number>;
  toolEnabled?: LayerToolEnabled;
  drag?: LayerDragFeedback | null;
}

export type LayersPanelElement =
  | { type: 'collapse' }
  | { type: 'tool'; tool: LayerTool }
  | { type: 'eye'; layerId: string }
  | { type: 'row'; layerId: string }
  | { type: 'panel' };

interface LayerToolSpec {
  tool: LayerTool;
  icon: IconName;
  tip: string;
}

const LAYER_TOOLS: readonly LayerToolSpec[] = [
  { tool: 'new', icon: 'plus', tip: 'New layer' },
  { tool: 'delete', icon: 'trash', tip: 'Delete layer' },
  { tool: 'rename', icon: 'pencil', tip: 'Rename layer' },
  { tool: 'selectAll', icon: 'viewfinder', tip: 'Select all notes in layer' },
  { tool: 'move', icon: 'arrows-right-left', tip: 'Move selected to layer' },
];

const LAYERS_PANEL = {
  width: 320,        // Width when expanded (enough for the title and 5 toolbar icons)
  rightMargin: 20,
  get y() { return EDITOR_LAYOUT.contentY + 10; }, // 190, lined up with the hitsound panel
  pad: 12,
  headerH: 44,
  rowH: 34,
  eyeSize: 18,
  toolSize: 26,
  toolGap: 4,
};

// Both drawLayersPanel and getLayersPanelElementAt get their layout from here
export function computeLayersPanelLayout(canvasWidth: number, layers: readonly Layer[] = [], collapsed = false) {
  const P = LAYERS_PANEL;
  // Collapsing only hides the rows, and the panel keeps its width and header
  const panelW = P.width;
  const x = canvasWidth - panelW - P.rightMargin;
  const y = P.y;

  const collapseRect = { x, y, width: 30, height: P.headerH };

  const toolCount = LAYER_TOOLS.length;
  const toolsTotalW = toolCount * P.toolSize + (toolCount - 1) * P.toolGap;
  const toolsX = x + panelW - P.pad - toolsTotalW;
  const toolY = y + (P.headerH - P.toolSize) / 2;
  const tools = LAYER_TOOLS.map((t, i) => ({
    ...t,
    rect: { x: toolsX + i * (P.toolSize + P.toolGap), y: toolY, width: P.toolSize, height: P.toolSize },
  }));

  const rowsY = y + P.headerH;
  const rows = collapsed ? [] : layers.map((layer, i) => {
    const rowY = rowsY + i * P.rowH;
    return {
      layerId: layer.id,
      name: layer.name,
      rowY,
      rowRect: { x, y: rowY, width: panelW, height: P.rowH },
      eyeRect: { x: x + P.pad, y: rowY + (P.rowH - P.eyeSize) / 2, width: P.eyeSize + 6, height: P.eyeSize },
    };
  });

  const height = collapsed ? P.headerH : (rowsY + layers.length * P.rowH + P.pad) - y;

  return { x, y, panelW, collapsed, height, collapseRect, tools, rows };
}

export const drawLayersPanel = (ctx: CanvasRenderingContext2D, canvasWidth: number, state: LayersPanelState | null | undefined, hoveredElement: string | null | undefined) => {
  const colors = getCanvasColors();
  const {
    layers = [], activeLayerId,
    hiddenLayerIds = new Set(), collapsed = false, memberCounts = {}, toolEnabled = {}, drag = null,
  }: LayersPanelState = state || {};
  const layout = computeLayersPanelLayout(canvasWidth, layers, collapsed);
  const { x, y, panelW, height } = layout;

  drawRoundedRect(ctx, x, y, panelW, height, 8, colors.panel, colors.border, 1);

  const chevHovered = hoveredElement === 'layers-collapse';
  drawIcon(ctx, collapsed ? 'chevron-right' : 'chevron-down', x + 16, y + LAYERS_PANEL.headerH / 2, 18,
    chevHovered ? colors.primary : colors.text);

  drawText(ctx, 'Layers', x + 30, y + LAYERS_PANEL.headerH / 2, getFont(16, 'bold'), colors.text, 'left');

  let tooltip: { text: string; rect: Rect } | null = null as { text: string; rect: Rect } | null;
  layout.tools.forEach(t => {
    const enabled = toolEnabled[t.tool] !== false;
    const hovered = hoveredElement === `layers-tool:${t.tool}`;
    const highlight = enabled && hovered; // Only enabled buttons get highlighted
    const bg = highlight ? colors.hover : colors.secondary;
    drawRoundedRect(ctx, t.rect.x, t.rect.y, t.rect.width, t.rect.height, 5, bg, highlight ? colors.primary : colors.border);
    const iconColor = !enabled ? colors.textMuted : (highlight ? colors.primary : colors.text);
    drawIcon(ctx, t.icon, t.rect.x + t.rect.width / 2, t.rect.y + t.rect.height / 2, 16, iconColor, !enabled ? { alpha: 0.5 } : undefined);
    // The tooltip still shows on hover when the button is disabled
    if (hovered) tooltip = { text: t.tip, rect: t.rect };
  });

  const dragging = drag?.dragging;
  layout.rows.forEach((row, index) => {
    const isSelected = row.layerId === activeLayerId; // Only one can be selected, so selected is the same as active
    const isHovered = hoveredElement === `layers-row:${row.layerId}`;
    const isHidden = hiddenLayerIds.has(row.layerId);
    const isDragSource = dragging && index === drag!.fromIndex;

    // Dim the row you're dragging so it looks "picked up"
    ctx.save();
    if (isDragSource) ctx.globalAlpha *= 0.4;

    if (isSelected) {
      drawRoundedRect(ctx, row.rowRect.x + 4, row.rowRect.y + 2, row.rowRect.width - 8, row.rowRect.height - 4, 6, colors.primary, colors.accentPrimaryHover);
    } else if (isHovered) {
      drawRoundedRect(ctx, row.rowRect.x + 4, row.rowRect.y + 2, row.rowRect.width - 8, row.rowRect.height - 4, 6, colors.hover, null);
    }

    const eyeHovered = hoveredElement === `layers-eye:${row.layerId}`;
    const eyeColor = eyeHovered ? colors.primary : (isHidden ? colors.textMuted : (isSelected ? colors.text : colors.textSecondary));
    drawIcon(ctx, isHidden ? 'eye-off' : 'eye',
      row.eyeRect.x + LAYERS_PANEL.eyeSize / 2, row.eyeRect.y + row.eyeRect.height / 2, 18, eyeColor);

    const textColor = isHidden ? colors.textMuted : (isSelected ? colors.text : colors.textSecondary);
    const nameX = row.rowRect.x + LAYERS_PANEL.pad + LAYERS_PANEL.eyeSize + 14;
    const maxNameW = row.rowRect.width - (nameX - row.rowRect.x) - 40;
    const name = truncateText(ctx, row.name || 'Layer', maxNameW, getFont(14), '…');
    drawText(ctx, name, nameX, row.rowRect.y + row.rowRect.height / 2, getFont(14), textColor, 'left');

    const count = memberCounts[row.layerId] || 0;
    drawText(ctx, String(count), row.rowRect.x + row.rowRect.width - LAYERS_PANEL.pad, row.rowRect.y + row.rowRect.height / 2, getFont(12), isSelected ? colors.text : colors.textMuted, 'right');

    ctx.restore();
  });

  // The line showing where the dragged row will drop
  if (dragging && layout.rows.length > 0) {
    const gap = Math.max(0, Math.min(drag!.overIndex, layout.rows.length));
    const lineY = gap < layout.rows.length
      ? layout.rows[gap].rowRect.y
      : layout.rows[layout.rows.length - 1].rowRect.y + LAYERS_PANEL.rowH;
    ctx.save();
    ctx.strokeStyle = colors.primary;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + LAYERS_PANEL.pad, lineY);
    ctx.lineTo(x + panelW - LAYERS_PANEL.pad, lineY);
    ctx.stroke();
    ctx.restore();
  }

  if (tooltip) {
    ctx.save();
    ctx.font = getFont(12);
    const tw = ctx.measureText(tooltip.text).width;
    const tipW = tw + 16;
    const tipH = 22;
    // Put it below the button if we can, lined up to the left edge so it doesn't run off the canvas
    let tipX = tooltip.rect.x + tooltip.rect.width / 2 - tipW / 2;
    const tipY = tooltip.rect.y + tooltip.rect.height + 4;
    if (tipX + tipW > x + panelW) tipX = x + panelW - tipW;
    if (tipX < x) tipX = x;
    drawRoundedRect(ctx, tipX, tipY, tipW, tipH, 4, colors.background, colors.border);
    drawText(ctx, tooltip.text, tipX + tipW / 2, tipY + tipH / 2, getFont(12), colors.text, 'center');
    ctx.restore();
  }

  return layout;
};

// The panel's own frame returns { type: 'panel' } so a click doesn't fall through to what's behind
export function getLayersPanelElementAt(
  x: number, y: number, canvasWidth: number, state: Pick<LayersPanelState, 'layers' | 'collapsed' | 'toolEnabled'> | null | undefined
): LayersPanelElement | null {
  const { layers = [], collapsed = false, toolEnabled = {} }: LayersPanelState = state || {};
  const layout = computeLayersPanelLayout(canvasWidth, layers, collapsed);
  const point = { x, y };

  if (isInsideElement(point, layout.collapseRect)) return { type: 'collapse' };

  for (const t of layout.tools) {
    if (isInsideElement(point, t.rect)) {
      if (toolEnabled[t.tool] === false) return { type: 'panel' }; // Disabled, so eat the click and do nothing
      return { type: 'tool', tool: t.tool };
    }
  }

  for (const row of layout.rows) {
    if (isInsideElement(point, row.eyeRect)) return { type: 'eye', layerId: row.layerId };
    if (isInsideElement(point, row.rowRect)) return { type: 'row', layerId: row.layerId };
  }

  if (isInsideElement(point, { x: layout.x, y: layout.y, width: layout.panelW, height: layout.height })) {
    return { type: 'panel' };
  }
  return null;
}

// How many notes and typing sections each layer has, for the count badges
export function computeLayerMemberCounts(composedNotes: readonly Layered[] = [], typingSections: readonly Layered[] = []): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const n of composedNotes) {
    const id = getNoteLayer(n);
    counts[id] = (counts[id] || 0) + 1;
  }
  for (const s of typingSections) {
    const id = getNoteLayer(s);
    counts[id] = (counts[id] || 0) + 1;
  }
  return counts;
}
