// Game mods, osu! style

import { getModMultiplier, getSpeedMultiplier } from '../../../../shared/scoring/odCalculations';
import type { Judgment } from '../../../../shared/types';

export type ModId =
  | 'nightcore' | 'double-time' | 'half-time' | 'daycore' | 'sudden-death' | 'no-fail' | 'autoplay' | 'perfect'
  | 'custom-rate' | 'custom-od' | 'touchscreen' | 'random' | 'mirror-horizontal' | 'mirror-vertical';

type ModCategory = 'difficulty-increase' | 'difficulty-reduction' | 'special' | 'unranked';

// The audio settings a speed mod changes, read by applyModEffects
interface ModEffects {
  playbackRate?: number;
  preservesPitch?: boolean;
}

export interface ModDefinition {
  id: ModId;
  name: string;
  shortName: string;
  description: string;
  category: ModCategory;
  color: string;
  scoreMultiplier: number;
  incompatibleWith: readonly ModId[];
  effects: ModEffects;
  unranked?: boolean;
}

// The active mods the way they're stored: their ids (serialize/deserialize)
type SerializedMods = string[];

type ModsListener = (mods: (ModDefinition | undefined)[]) => void;

type ModBase = Pick<ModDefinition, 'id' | 'name' | 'shortName' | 'description' | 'category' | 'color'>;

// Multipliers and rates come from the shared table the server uses, so never write them out here
const scoreMultiplierOf = (shortName: string): number => getModMultiplier([shortName]);
const rateOf = (shortName: string): number => getSpeedMultiplier([shortName]);

// The speed mods, which a custom rate (CR) takes the place of
export const SPEED_MOD_IDS: readonly ModId[] = ['nightcore', 'double-time', 'half-time', 'daycore'];

// The one order mods are shown, saved and submitted in
const MOD_ORDER: readonly string[] = ['NC', 'DT', 'HT', 'DC', 'NF', 'SD', 'PF', 'AT', 'CR', 'CO', 'TS', 'RD', 'MH', 'MV'];

export const modRank = (shortName: string | undefined): number => {
  const i = MOD_ORDER.indexOf(shortName as string);
  return i === -1 ? MOD_ORDER.length : i;
};

// A speed mod turns off the other speed mods and Custom Rate
const speedMod = (def: ModBase, preservesPitch: boolean): ModDefinition => ({
  ...def,
  scoreMultiplier: scoreMultiplierOf(def.shortName),
  incompatibleWith: [...SPEED_MOD_IDS.filter(other => other !== def.id), 'custom-rate'],
  effects: {
    playbackRate: rateOf(def.shortName),
    preservesPitch
  }
});

const rankedMod = ({ incompatibleWith, ...def }: ModBase & Pick<ModDefinition, 'incompatibleWith'>): ModDefinition =>
  ({ ...def, scoreMultiplier: scoreMultiplierOf(def.shortName), incompatibleWith, effects: {} });

// Unranked mods are saved and submitted, but never count on a board or a total
// Custom Rate and Custom OD values go with the play as `modSettings`
const unrankedMod = (
  def: Pick<ModDefinition, 'id' | 'name' | 'shortName' | 'description'> & Partial<Pick<ModDefinition, 'incompatibleWith'>>
): ModDefinition => ({
  category: 'unranked',
  unranked: true,
  color: '#9a9aa8',
  scoreMultiplier: 1,
  incompatibleWith: [],
  // Gameplay reads what they do from the run's config, not from here
  effects: {},
  ...def
});

// In mods-panel order, built per manager so no two share a definition object
const defaultMods = (): ModDefinition[] => [
  speedMod({
    id: 'nightcore', name: 'Nightcore', shortName: 'NC', description: '1.5x speed with high pitch',
    category: 'difficulty-increase', color: '#ff69b4'
  }, false),
  speedMod({
    id: 'double-time', name: 'Double Time', shortName: 'DT', description: '1.5x speed',
    category: 'difficulty-increase', color: '#ff69b4'
  }, true),
  speedMod({
    id: 'half-time', name: 'Half Time', shortName: 'HT', description: '0.75x speed',
    category: 'difficulty-reduction', color: '#45b7d1'
  }, true),
  rankedMod({
    id: 'sudden-death', name: 'Sudden Death', shortName: 'SD', description: 'Miss a note and fail',
    category: 'difficulty-increase', color: '#e67e22',
    incompatibleWith: ['no-fail', 'perfect']
  }),
  speedMod({
    id: 'daycore', name: 'Daycore', shortName: 'DC', description: '0.75x speed with low pitch',
    category: 'difficulty-reduction', color: '#45b7d1'
  }, false),
  rankedMod({
    id: 'no-fail', name: 'No Fail', shortName: 'NF', description: 'Cannot fail',
    category: 'difficulty-reduction', color: '#28a745',
    incompatibleWith: ['sudden-death', 'perfect']
  }),
  rankedMod({
    id: 'autoplay', name: 'Autoplay', shortName: 'AT', description: 'Watch a perfect playthrough',
    category: 'special', color: '#9370DB',
    incompatibleWith: []
  }),
  rankedMod({
    id: 'perfect', name: 'Perfect', shortName: 'PF', description: 'Anything less than SS and fail',
    category: 'difficulty-increase', color: '#e67e22',
    incompatibleWith: ['no-fail', 'sudden-death']
  }),
  unrankedMod({
    id: 'custom-rate', name: 'Custom Rate', shortName: 'CR', description: 'Play at any speed',
    incompatibleWith: SPEED_MOD_IDS
  }),
  unrankedMod({ id: 'custom-od', name: 'Custom OD', shortName: 'CO', description: 'Set your own hit windows' }),
  unrankedMod({ id: 'touchscreen', name: 'Touchscreen', shortName: 'TS', description: 'Tap the keys on screen' }),
  // Mirroring a random layout is just another random layout, so Random and the mirrors exclude
  // each other (MH+MV together is still allowed)
  unrankedMod({
    id: 'random', name: 'Random', shortName: 'RD', description: 'Every note on a random key',
    incompatibleWith: ['mirror-horizontal', 'mirror-vertical']
  }),
  unrankedMod({
    id: 'mirror-horizontal', name: 'Horizontal Mirror', shortName: 'MH', description: 'Flip each row left to right',
    incompatibleWith: ['random']
  }),
  unrankedMod({
    id: 'mirror-vertical', name: 'Vertical Mirror', shortName: 'MV', description: 'Flip the rows top to bottom',
    incompatibleWith: ['random']
  }),
];

export class ModsManager {
  activeMods = new Set<string>();
  modDefinitions = new Map<string, ModDefinition>(defaultMods().map(mod => [mod.id, mod]));
  // A set rather than one slot, because the song select and the mods panel both listen
  listeners = new Set<ModsListener>();
  // Above 0 while silently() is running
  silenced = 0;

  toggleMod(modId: string): boolean {
    const mod = this.modDefinitions.get(modId);
    if (!mod) return false;

    if (this.activeMods.has(modId)) {
      this.activeMods.delete(modId);
    } else {
      for (const incompatibleId of mod.incompatibleWith) this.activeMods.delete(incompatibleId);
      this.activeMods.add(modId);
    }
    this.notify();
    return true;
  }

  isModActive(modId: string): boolean {
    return this.activeMods.has(modId);
  }

  checkInstantFail(judgment: Judgment): boolean {
    return (this.isModActive('sudden-death') && judgment === 'miss') ||
      // A catch has no timing grade, so catching it is as good as it gets
      (this.isModActive('perfect') && judgment !== 'perfect' && judgment !== 'caught');
  }

  getActiveMods(): (ModDefinition | undefined)[] {
    return Array.from(this.activeMods)
      .map(id => this.modDefinitions.get(id))
      .sort((a, b) => modRank(a?.shortName) - modRank(b?.shortName));
  }

  getAllMods(): ModDefinition[] {
    return Array.from(this.modDefinitions.values());
  }

  getScoreMultiplier(): number {
    return getModMultiplier(this.getActiveMods().filter(Boolean).map(mod => mod!.shortName));
  }

  applyModEffects(gameSettings: Record<string, unknown>): Record<string, unknown> {
    const settings = { ...gameSettings };
    for (const modId of this.activeMods) Object.assign(settings, this.modDefinitions.get(modId)?.effects);
    return settings;
  }

  clearAllMods(): void {
    this.activeMods.clear();
    this.notify();
  }

  subscribe(listener: ModsListener): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  // Runs `fn` without telling listeners, so a replay swapping mods never reaches the song select
  silently<T>(fn: () => T): T {
    this.silenced++;
    try {
      return fn();
    } finally {
      this.silenced--;
    }
  }

  notify(): void {
    if (this.silenced) return;
    const mods = this.getActiveMods();
    for (const listener of [...this.listeners]) listener(mods);
  }

  serialize(): SerializedMods {
    return Array.from(this.activeMods);
  }

  deserialize(modIds: Iterable<string>): void {
    this.activeMods.clear();
    for (const modId of modIds) {
      if (this.modDefinitions.has(modId)) this.activeMods.add(modId);
    }
    this.notify();
  }
}

export const modsManager = new ModsManager();
