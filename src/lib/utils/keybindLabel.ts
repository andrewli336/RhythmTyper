// A raw `KeyboardEvent.key`
// UNBOUND, the empty string, never matches a key
// Unlike null, it passes the schema's string check
export const UNBOUND = '';

export const formatKeybind = (key: string): string => {
  if (key === UNBOUND) return 'None';
  if (key === ' ') return 'Space';
  return key;
};
