// A timestamp the way the API sends it: ISO 8601 UTC, or null if there isn't one
function iso(t: Date | string | number | null | undefined): string | null {
  return t ? new Date(t).toISOString() : null;
}

export { iso };
