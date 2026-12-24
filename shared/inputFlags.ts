// input flags sent with scores and unfinished attempts

const CHEAT_FLAG_KINDS = ['untrusted-keydown', 'untrusted-keyup'] as const;
export type CheatFlagKind = (typeof CHEAT_FLAG_KINDS)[number];

export const MAX_FLAG_KEYS = 16;
export const MAX_FLAG_COUNT = 1_000_000;
export const MAX_FLAG_KEY_LENGTH = 32;

export interface CheatFlag {
  kind: CheatFlagKind;
  count: number;
  firstInputIndex: number | null;
  keys: string[];
}

export function copyFlags(flags: CheatFlag[]): CheatFlag[] {
  return flags.map((flag) => ({ ...flag, keys: [...flag.keys] }));
}

export function isCheatFlagKind(value: unknown): value is CheatFlagKind {
  return typeof value === 'string' && (CHEAT_FLAG_KINDS as readonly string[]).includes(value);
}
