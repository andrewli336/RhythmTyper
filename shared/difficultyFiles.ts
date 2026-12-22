// Shared so "a difficulty's own file" means the same on both sides
// A difficulty without its own file uses the one in meta.json

// A difficulty's own file name, or null if it uses the mapset's
// Naming the mapset's file doesn't count as its own
function ownFile(name: unknown, mapsetName: string | null | undefined): string | null {
  return (typeof name === 'string' && name && name !== mapsetName) ? name : null;
}

// The bgFile if the map lists one, otherwise the mapset's first listed one, otherwise null
function backgroundFor(bgFile: string | null | undefined, backgroundNames: readonly string[] | null | undefined): string | null {
  const names = backgroundNames || [];
  if (bgFile && names.indexOf(bgFile) !== -1) return bgFile;
  return names.length > 0 ? names[0] : null;
}

export { backgroundFor, ownFile };
