// The 30 physical keys in QWERTY order, shared because the server checks note keys against it
// keyboardLayouts.test.ts keeps it in step with KEYBOARD_LAYOUTS.qwerty

const CORE_KEYS = 'qwertyuiopasdfghjkl;zxcvbnm,./';
// Frozen, so anyone who needs a longer list has to copy it
const CORE_KEY_LIST = Object.freeze(CORE_KEYS.split(''));
const CORE_KEY_SET: ReadonlySet<string> = new Set(CORE_KEY_LIST);

const isCoreKey = (key: unknown): boolean => CORE_KEY_SET.has(String(key).toLowerCase());

// The number row's physical keys, left to right, which custom keys can turn on
const NUMBER_ROW_KEYS = '1234567890';
const NUMBER_ROW_KEY_LIST = Object.freeze(NUMBER_ROW_KEYS.split(''));
const NUMBER_ROW_KEY_SET: ReadonlySet<string> = new Set(NUMBER_ROW_KEY_LIST);

// The key mode: 30 keys, plus 10 for the number row and 1 for the spacebar
// That gives 30K, 31K, 40K or 41K
const keyCountFor = (numberRow: boolean, spacebar: boolean): number => 30 + (numberRow ? 10 : 0) + (spacebar ? 1 : 0);

export { CORE_KEYS, CORE_KEY_LIST, CORE_KEY_SET, isCoreKey, keyCountFor, NUMBER_ROW_KEYS, NUMBER_ROW_KEY_LIST, NUMBER_ROW_KEY_SET };
