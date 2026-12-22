// How long a map plays, from its first object to its last, without the lead-in
// Star ratings get it as the duration, so the editor and the upload must agree

// A note or typing section, where a point note might give `time` instead of `startTime`
interface TimedObject {
  startTime?: number;
  time?: number;
  endTime?: number;
}

const MAX_DURATION_SECONDS = 3600; // capped at one hour

// unitsPerSecond is 1 for seconds and 1000 for ms
// Negative and non-finite times are skipped
function playableLengthSeconds(
  notes: readonly TimedObject[] | null | undefined,
  typingSections: readonly TimedObject[] | null | undefined,
  unitsPerSecond: number,
): number {
  let min = Infinity;
  let max = -Infinity;

  const consider = (value: number | undefined): void => {
    if (value !== undefined && Number.isFinite(value) && value >= 0) {
      if (value < min) min = value;
      if (value > max) max = value;
    }
  };

  for (const note of notes || []) {
    consider(note.startTime ?? note.time);
    consider(note.endTime);
  }

  for (const section of typingSections || []) {
    consider(section.startTime);
    consider(section.endTime);
  }

  if (!Number.isFinite(min) || !Number.isFinite(max)) return 0;

  return Math.min(MAX_DURATION_SECONDS, Math.max(0, (max - min) / unitsPerSecond));
}

export { playableLengthSeconds };
