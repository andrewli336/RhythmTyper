// A block note's outline as drawn, shared by the renderers and the editor's click test so a
// click lands on what's drawn

import settingsManager from '../managers/settingsManager';
import { recordPath } from './mineSpikes';
import { addShapePath } from './skinShapes';
import { blockGeometry, NECK } from './blockShape';
import { keyCenters } from '../systems/keyboard/customKeyboardLayout';
import { lruCache } from '../../lib/utils/lruCache';
import { bridgePairs } from '../systems/notes/blocks';
import type { BlockGeometry, BlockMember, DiskAnchor } from './blockShape';
import type { KeyCentersSource } from '../systems/keyboard/customKeyboardLayout';
import type { Point, Rect } from '../../constants/ui/editorElements';
import type { Note } from '../../../shared/types';

// The parts of a block's notes the outline reads
export type BlockOutlineNote = Pick<Note, 'key' | 'bridges'>;

interface Size {
  width: number;
  height: number;
}

interface Place {
  key: string;
  center: Point;
  spacebar: Size | null;
}

interface LastBlock {
  members: BlockOutlineNote[];
  centers: (Point | null)[];
  keySize: number;
  spaceWidth: number;
  spaceHeight: number;
  shapeType: string;
  cornerRadius: number;
  thickness: number;
  geometry: BlockGeometry;
}

const units = lruCache<string, Point[]>(4);

// The player's key shape at radius 1 around (0,0), and what it was made from
function keyUnit() {
  const key = `${settingsManager.get('visual.shapeType')}|${settingsManager.get('visual.cornerRadius')}`;
  return { key, unit: units.get(key, () => recordPath(c => addShapePath(c, 0, 0, 1)))! };
}

// Enough for every block on screen, or every outline and tube gets rebuilt each frame
const outlines = lruCache<string, BlockGeometry>(128);

function outlineOf(places: readonly Place[], keySize: number, bridges: [string, string][] | null): BlockGeometry | null | undefined {
  if (places.length === 0) return null;
  const { key, unit } = keyUnit();
  const radius = keySize / 2;
  const thickness = settingsManager.get('visual.blockBridgeThickness') ?? NECK;
  const cacheKey = [key, keySize, thickness, bridges ? bridges.join(';') : '', ...places.map(({ center, spacebar }) =>
    `${center.x},${center.y}${spacebar ? `,${spacebar.width},${spacebar.height}` : ''}`)].join('|');
  return outlines.get(cacheKey, () => blockGeometry(places.map(({ key: k, center, spacebar }): BlockMember => (spacebar
    ? { ...spacebarMember(center, spacebar), key: k }
    : { key: k, center, unit, radius })), { radius, thickness, bridges }));
}

// The spacebar's rounded rect, shrinking toward its centre line, where a bridge starts from
// the biggest disk inside it nearest the other key
function spacebarMember(center: Point, { width, height }: Size): Required<Pick<BlockMember, 'center' | 'outline' | 'anchor'>> {
  const dims = (scale: number, grow: number) => ({ w: width - height * (1 - scale) + 2 * grow, h: height * scale + 2 * grow });
  return {
    center,
    outline: (scale, grow) => {
      const { w, h } = dims(scale, grow);
      if (!(w > 0 && h > 0)) return null;
      return recordPath(ctx => ctx.roundRect(center.x - w / 2, center.y - h / 2, w, h, Math.max(0, h * 0.4)));
    },
    anchor: (scale, grow, to): DiskAnchor => {
      const { w, h } = dims(scale, grow);
      const reach = Math.max(0, (w - h) / 2);
      return { center: { x: center.x + Math.max(-reach, Math.min(reach, to.x - center.x)), y: center.y }, radius: h / 2 };
    },
  };
}

// The last geometry for each block, reused while nothing changed
// That saves building the full cache key and its arrays for every block every frame
const lastByLead = new WeakMap<BlockOutlineNote, LastBlock>();

function sameBlock(hit: LastBlock, members: readonly BlockOutlineNote[], centers: Map<string, Point>, kb: KeyCentersSource): boolean {
  if (hit.members.length !== members.length || hit.keySize !== kb.keySize
    || hit.spaceWidth !== kb.spaceWidth || hit.spaceHeight !== kb.spaceHeight
    || hit.shapeType !== settingsManager.get('visual.shapeType')
    || hit.cornerRadius !== settingsManager.get('visual.cornerRadius')
    || hit.thickness !== settingsManager.get('visual.blockBridgeThickness')) return false;
  for (let i = 0; i < members.length; i++) {
    const note = members[i];
    if (note !== hit.members[i]) return false;
    const c = centers.get(note.key), h = hit.centers[i];
    if (c ? !h || c.x !== h.x || c.y !== h.y : h) return false;
  }
  return true;
}

// Built from the renderer's keyboard (computeKeyboardLayout's result)
export function blockOutlineOnKeyboard(members: readonly BlockOutlineNote[], kb: KeyCentersSource, layoutId: string): BlockGeometry | null | undefined {
  const centers = keyCenters(kb, layoutId);
  const hit = lastByLead.get(members[0]);
  if (hit && sameBlock(hit, members, centers, kb)) return hit.geometry;
  const geometry = fullOutlineOnKeyboard(members, kb, centers);
  if (geometry) {
    lastByLead.set(members[0], {
      members: members.slice(),
      centers: members.map(note => centers.get(note.key) ?? null),
      keySize: kb.keySize, spaceWidth: kb.spaceWidth, spaceHeight: kb.spaceHeight,
      shapeType: settingsManager.get('visual.shapeType'),
      cornerRadius: settingsManager.get('visual.cornerRadius'),
      thickness: settingsManager.get('visual.blockBridgeThickness'),
      geometry,
    });
  }
  return geometry;
}

function fullOutlineOnKeyboard(members: readonly BlockOutlineNote[], kb: KeyCentersSource, centers: Map<string, Point>) {
  const places = members.filter(note => centers.has(note.key)).map((note): Place => ({
    key: note.key,
    center: centers.get(note.key)!,
    spacebar: note.key === ' ' ? { width: kb.spaceWidth, height: kb.spaceHeight } : null,
  }));
  return outlineOf(places, kb.keySize, bridgePairs(members));
}

// Built from each member's key rect (the editor's getKeyBounds)
export function blockOutlineFromBounds(members: readonly BlockOutlineNote[], boundsOf: (note: BlockOutlineNote) => Rect | null | undefined): BlockGeometry | null | undefined {
  const rects = members.map(note => ({ note, rect: boundsOf(note) })).filter(r => r.rect);
  const keyed = rects.find(r => r.note.key !== ' ');
  if (!keyed) return null;
  const keySize = keyed.rect!.width;
  return outlineOf(rects.map(({ note, rect }): Place => ({
    key: note.key,
    center: { x: rect!.x + rect!.width / 2, y: rect!.y + rect!.height / 2 },
    spacebar: note.key === ' ' ? { width: rect!.width, height: rect!.height } : null,
  })), keySize, bridgePairs(members));
}
