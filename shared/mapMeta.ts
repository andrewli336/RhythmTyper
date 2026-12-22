// A map's preview point from its metadata
// Only parses, and clamping to the song's length is up to the caller

// -1 means "not set", and 0 is valid, so neither a falsy check nor a bare Number() works
function normalizePreviewTime(value: unknown): number {
  if (value === null || value === undefined || value === '') return -1;
  const ms = Number(value);
  return Number.isFinite(ms) ? ms : -1;
}

// Whether to seek a preview to its point, or fall back to the middle of the song
function hasPreviewPoint(value: unknown): boolean {
  return normalizePreviewTime(value) >= 0;
}

export { hasPreviewPoint, normalizePreviewTime };
