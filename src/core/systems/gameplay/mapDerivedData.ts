// Pure values worked out from the loaded map for a run (GameplayRenderer memoises them)

import { getHorizontalMirrorMap, getVerticalMirrorMap, randomizeLayout, seededRandom } from '../keyboard/noteMirrorHelpers';
import { CORE_KEY_SET, NUMBER_ROW_KEY_LIST } from '../../../../shared/keys';
import { countJudgments, isPointNote } from '../../../../shared/noteKinds';
import { splitBursts, burstKeys } from '../../../../shared/bursts';
import type { BlockId } from '../../../../shared/types';
import type { MapNote, MapTypingSection } from '../../../types/notes';
import type { GameplayConfig } from './gameplayConfig';
import type { GameplayBurst } from './burstTracker';

// A difficulty's data and metadata, in the map loader's shapes
export interface RunDifficulty {
  notes?: MapNote[];
  bursts?: GameplayBurst[];
  typingSections?: MapTypingSection[];
  customKeysEnabled?: boolean;
  numberRowEnabled?: boolean;
  spacebarEnabled?: boolean;
}

type NoteMoves = Partial<Pick<GameplayConfig, 'randomNotePlacement' | 'horizontalMirror' | 'verticalMirror'>>;

export interface CustomKeysConfig {
  customKeysEnabled: boolean;
  numberRowEnabled: boolean;
  spacebarEnabled: boolean;
}

type MovedNote = MapNote & { fromKey?: string };

function allowedKeysFor(
  difficultyData: RunDifficulty | null | undefined, difficulty: RunDifficulty | null | undefined
): { allowedKeys: Set<string>; numberRow: boolean } {
  const customEnabled = difficultyData?.customKeysEnabled || difficulty?.customKeysEnabled || false;
  const numberRow = difficultyData?.numberRowEnabled || difficulty?.numberRowEnabled || false;
  const spacebar = difficultyData?.spacebarEnabled || difficulty?.spacebarEnabled || false;
  const allowedKeys = new Set<string>(CORE_KEY_SET); // A copy, so the shared set never picks up extra keys
  if (customEnabled && numberRow) NUMBER_ROW_KEY_LIST.forEach(k => allowedKeys.add(k));
  if (customEnabled && spacebar) allowedKeys.add(' ');
  return { allowedKeys, numberRow };
}

function mirrorFor(gameplayConfig: NoteMoves, numberRow: boolean): ((key: string) => string) | null {
  const maps: Map<string, string>[] = [];
  if (gameplayConfig.horizontalMirror) maps.push(getHorizontalMirrorMap());
  if (gameplayConfig.verticalMirror) maps.push(getVerticalMirrorMap(numberRow));
  if (maps.length === 0) return null;
  return (key: string) => maps.reduce((k, renames) => renames.get(k) ?? k, key);
}

// A Random play with no seed keeps the map's layout
export function buildGameplayNotes({ difficultyData, difficulty, gameplayConfig, placementSeed = null }: {
  difficultyData: RunDifficulty | null | undefined;
  difficulty?: RunDifficulty | null;
  gameplayConfig: NoteMoves;
  placementSeed?: number | null;
}): MapNote[] {
  // Bursts are read separately, whether or not the notes were already split
  let notesArray: MovedNote[] = splitBursts(difficultyData?.notes || []).notes;

  // Drops leftover notes on custom keys that are turned off
  const { allowedKeys, numberRow } = allowedKeysFor(difficultyData, difficulty);
  notesArray = notesArray.filter(n => allowedKeys.has(n.key));

  // Block bridges name keys, so a mod that moves keys has to rename them
  const moves = (gameplayConfig.randomNotePlacement || gameplayConfig.horizontalMirror || gameplayConfig.verticalMirror)
    && notesArray.some(n => n.bridges);
  if (moves) notesArray = notesArray.map(n => (n.bridges ? { ...n, fromKey: n.key } : n));

  if (gameplayConfig.randomNotePlacement && Number.isInteger(placementSeed) && notesArray.length > 0) {
    notesArray = randomizeLayout(notesArray, Array.from(allowedKeys), seededRandom(placementSeed!));
  }

  const mirror = mirrorFor(gameplayConfig, numberRow);
  if (mirror && notesArray.length > 0) notesArray = notesArray.map(note => ({ ...note, key: mirror(note.key) }));

  return moves ? withBridgesRekeyed(notesArray) : notesArray;
}

// A parsed file has `bursts`, but a difficulty from storage keeps them among its notes
// Random leaves them where they are
export function buildGameplayBursts({ difficultyData, difficulty, gameplayConfig, testMode = false, startTime = 0 }: {
  difficultyData: RunDifficulty | null | undefined;
  difficulty?: RunDifficulty | null;
  gameplayConfig: NoteMoves;
  testMode?: boolean;
  startTime?: number;
}): GameplayBurst[] {
  const source = difficultyData?.bursts ?? splitBursts(difficultyData?.notes || []).bursts;
  const { allowedKeys, numberRow } = allowedKeysFor(difficultyData, difficulty);
  const mirror = mirrorFor(gameplayConfig, numberRow);
  const bursts: GameplayBurst[] = [];
  for (const burst of source) {
    if (testMode && startTime > 0 && burst.endTime <= startTime) continue;
    const keys = burstKeys(burst).filter(k => allowedKeys.has(k)).map(k => (mirror ? mirror(k) : k));
    if (keys.length > 0) bursts.push({ ...burst, key: keys[0], keys });
  }
  return bursts;
}

function withBridgesRekeyed(notes: MovedNote[]): MapNote[] {
  const renames = new Map<BlockId | undefined, Map<string, string>>();
  for (const n of notes) {
    if (n.fromKey === undefined) continue;
    if (!renames.has(n.block)) renames.set(n.block, new Map());
    renames.get(n.block)!.set(n.fromKey, n.key);
  }
  return notes.map(n => {
    if (n.fromKey === undefined) return n;
    const { fromKey: _from, ...rest } = n;
    const rename = renames.get(n.block);
    return { ...rest, bridges: n.bridges!.map(k => rename!.get(k) ?? k) };
  });
}

export function buildTypingSections({ difficultyData, testMode, startTime }: {
  difficultyData: RunDifficulty | null | undefined;
  testMode?: boolean;
  startTime?: number;
}): MapTypingSection[] {
  const sections = difficultyData?.typingSections || [];
  if (testMode && startTime! > 0) {
    return sections.filter(section => section.endTime > startTime!);
  }
  return sections;
}

export function computeLastGameplayObjectTime(
  notes: readonly MapNote[], typingSections: readonly MapTypingSection[], bursts: readonly GameplayBurst[] = []
): number {
  let lastTime = 0;
  for (const burst of bursts) lastTime = Math.max(lastTime, burst.endTime);
  notes.forEach(note => {
    if (isPointNote(note)) {
      lastTime = Math.max(lastTime, note.startTime);
    } else if (note.type === 'hold') {
      lastTime = Math.max(lastTime, note.endTime!);
    }
  });
  typingSections.forEach(section => {
    lastTime = Math.max(lastTime, section.endTime);
  });
  return lastTime;
}

// Where the server's length_seconds span begins
// Anything before it is lead-in, which playtime shouldn't count
export function computeFirstGameplayObjectTime(
  notes: readonly MapNote[], typingSections: readonly MapTypingSection[], bursts: readonly GameplayBurst[] = []
): number {
  let first = Infinity;
  for (const burst of bursts) first = Math.min(first, burst.startTime);
  for (const note of notes) {
    const t = note.startTime;
    if (Number.isFinite(t) && t < first) first = t;
  }
  for (const section of typingSections) {
    if (Number.isFinite(section.startTime) && section.startTime < first) first = section.startTime;
  }
  return Number.isFinite(first) ? Math.max(0, first) : 0;
}

// What the server expects a play to have, with each burst one judgment
export function computeExpectedTotalJudgments(
  allNotes: readonly MapNote[], typingSections: readonly MapTypingSection[], bursts: readonly unknown[] = []
): number {
  return countJudgments(allNotes, typingSections) + bursts.length;
}

// A new object on every call, because callers rely on getting a new identity each render
export function buildCustomKeysConfig(
  map: { difficulties?: Record<string, RunDifficulty | undefined>; currentDifficulty?: string } | null | undefined,
  difficulty: RunDifficulty | null | undefined
): CustomKeysConfig {
  const currentDiff = map?.difficulties?.[map?.currentDifficulty as string];
  return {
    customKeysEnabled: difficulty?.customKeysEnabled || currentDiff?.customKeysEnabled || false,
    numberRowEnabled: difficulty?.numberRowEnabled || currentDiff?.numberRowEnabled || false,
    spacebarEnabled: difficulty?.spacebarEnabled || currentDiff?.spacebarEnabled || false,
  };
}
