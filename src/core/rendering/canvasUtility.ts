import type { Point, Rect } from '../../constants/ui/editorElements';

// The only rect hit-test for {x, y, width, height}, edges inclusive
export const isInsideElement = (point: Point, element: Rect): boolean =>
  point.x >= element.x &&
  point.x <= element.x + element.width &&
  point.y >= element.y &&
  point.y <= element.y + element.height;
