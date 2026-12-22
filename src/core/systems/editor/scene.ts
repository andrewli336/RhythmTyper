// A tab's clickable nodes, each { id, rect, enabled }, built every frame from the tab's layout
// The renderer draws them and click and hover hit-test the same nodes, so they always agree
// Where nodes overlap the earlier one wins, and a disabled node is drawn but can't be clicked
import { isInsideElement } from '../../rendering/canvasUtility';
import type { Point, Rect } from '../../../constants/ui/editorElements';

// A scene node, which each scene extends with whatever its handler dispatches on
export interface SceneNode {
  id: string;
  rect: Rect;
  enabled: boolean;
}

export function hitTest<N extends SceneNode>(nodes: readonly N[], point: Point): N | null {
  return nodes.find(node => node.enabled && isInsideElement(point, node.rect)) ?? null;
}

export const nodeById = <N extends SceneNode>(nodes: readonly N[], id: string): N | null => nodes.find(node => node.id === id) ?? null;
