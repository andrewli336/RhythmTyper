// A block's drawn bridges as pairs of keys: the saved ones, plus automatic ones that join
// whatever the saved ones leave unconnected
// Uses the keyboard noteClickHelpers hit-tests, so the block button acts on what the mapper sees

import settingsManager from '../../../managers/settingsManager';
import { getKeyBounds } from '../../keyboard/keyboardLayoutHelpers';
import { mapPhysicalToLayoutKey } from '../../keyboard/keyboardLayouts';
import { blockOutlineFromBounds } from '../../../rendering/blockOutline';
import type { BlockOutlineNote } from '../../../rendering/blockOutline';
import type { CustomFlags } from '../editorDocument';

// A block's members -> the key pairs its bridges join
export type DrawnBridges = (members: readonly BlockOutlineNote[]) => [string, string][];

const resolvers = new Map<string, DrawnBridges>();

// (members) -> [[keyA, keyB], ...], for a difficulty's keyboard
export function drawnBridgesFor(difficulty: CustomFlags | null | undefined): DrawnBridges {
  const flags: [boolean, boolean, boolean] = [!!difficulty?.customKeysEnabled, !!difficulty?.numberRowEnabled, !!difficulty?.spacebarEnabled];
  const layoutId = settingsManager.get('keyboard.layout');
  const id = `${flags.join()}|${layoutId}`;
  if (!resolvers.has(id)) {
    const boundsOf = (note: BlockOutlineNote) => getKeyBounds(mapPhysicalToLayoutKey(note.key, layoutId), ...flags);
    resolvers.set(id, (members) => {
      const geometry = blockOutlineFromBounds(members, boundsOf);
      return geometry ? geometry.links.map(({ a, b }): [string, string] => [a.key!, b.key!]) : [];
    });
  }
  return resolvers.get(id)!;
}
