// An upload's difficulties, validated and star-rated before any file is written
import type { PoolClient } from "pg";
import { newDocId } from "../db/ids";
import { calculateStarRating } from "../formulas/formulas";
import { transformOD } from "../../../shared/scoring/modTransforms";
import { playableLengthSeconds } from "../../../shared/mapLength";
import { keyCountFor } from "../../../shared/keys";
import { countedNotes } from "../../../shared/blocks";
import type { FileNote } from "../../../shared/types";
import {
  validateTypingSections, validateNotes, sanitizeMapText, normalizeOD, type ValidTypingSection,
} from "./rtmShared";
import type { ExtractedDifficulty, MinimalNote } from "./mapMetadataExtractor";

interface ProcessedDifficulty {
  originalDiff: ExtractedDifficulty;
  name: string | undefined;
  overallDifficulty: number;
  starRating: number;
  starRatingNC: number;
  overallDifficultyNC: number;
  starRatingHT: number;
  overallDifficultyHT: number;
  validatedNotes: MinimalNote[];
  validatedSections: ValidTypingSection[];
  diffDuration: number;
}

interface DifficultyRow {
  id: string;
  name: string | undefined;
  starRating: number;
  starRatingNC: number;
  starRatingHT: number;
  overallDifficulty: number;
  odNC: number;
  odHT: number;
  noteCount: number;
  tapCount: number;
  catchCount: number;
  holdCount: number;
  typingCount: number;
  length: number;
  notes: MinimalNote[];
  typingSections: ValidTypingSection[];
  backgroundUrl?: string | null;
  keyCount?: number;
}

// Upserted on (mapset_id, name), because profiles and the public /v2/maps/:difficultyId
// need stable ids
// play_count is left out so an upload never resets it
// The .rtm's diffId is a different id from this one
const DIFFICULTY_COLUMNS = [
  "star_rating", "star_rating_nc", "star_rating_ht", "overall_difficulty",
  "od_nc", "od_ht", "note_count", "tap_count", "catch_count", "hold_count",
  "typing_count", "length_seconds", "notes", "typing_sections", "sr_version",
  "background_url", "key_count",
];

const DIFFICULTY_UPSERT = `
  INSERT INTO difficulties (id, mapset_id, name, ${DIFFICULTY_COLUMNS.join(", ")},
    last_calculated)
  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20, now())
  ON CONFLICT (mapset_id, name) DO UPDATE SET
    ${DIFFICULTY_COLUMNS.map((c) => `${c} = EXCLUDED.${c}`).join(",\n    ")},
    last_calculated = now()`;

// Keeps the id of any difficulty whose name is still there
// diffRows[].id is only used for new ones
async function upsertDifficulties(c: PoolClient, mapsetId: string, diffRows: DifficultyRow[], srVersion: string): Promise<void> {
  // Only drop what this upload removed
  // ALL() over an empty list is false, so an empty list doesn't clear everything
  await c.query(
    `DELETE FROM difficulties WHERE mapset_id = $1 AND name <> ALL($2::text[])`,
    [mapsetId, diffRows.map((d) => d.name)]);
  for (const d of diffRows) {
    await c.query(DIFFICULTY_UPSERT,
      [d.id, mapsetId, d.name, d.starRating, d.starRatingNC, d.starRatingHT,
        d.overallDifficulty, d.odNC, d.odHT, d.noteCount, d.tapCount,
        d.catchCount, d.holdCount, d.typingCount, d.length,
        JSON.stringify(d.notes), JSON.stringify(d.typingSections), srVersion,
        d.backgroundUrl ?? null, d.keyCount ?? 30]);
  }
}

// Runs before any file is stored, one star job at a time since score submits share the workers
// A timeout fails the upload instead of storing 0
async function processDifficulties(difficulties: ExtractedDifficulty[]): Promise<ProcessedDifficulty[]> {
  const processedDifficulties: ProcessedDifficulty[] = [];
  for (const diff of difficulties) {
    const baseOD = normalizeOD(diff.overallDifficulty);
    const validatedNotes = validateNotes(diff.notes);
    const validatedSections = validateTypingSections(diff.typingSections);
    const diffDuration = playableLengthSeconds(validatedNotes, validatedSections, 1000);
    const srInput = {
      difficulty: {
        // Already validated, so every kept note has a finite time and a known type
        notes: validatedNotes as FileNote[], typingSections: validatedSections,
        overallDifficulty: baseOD
      },
      metadata: { duration: diffDuration || 60 },
    };
    const starRating = await calculateStarRating({ ...srInput, mods: [] });
    const starRatingNC = await calculateStarRating({ ...srInput, mods: ["NC"] });
    const starRatingHT = await calculateStarRating({ ...srInput, mods: ["HT"] });
    processedDifficulties.push({
      originalDiff: diff,
      name: sanitizeMapText(diff.name),
      overallDifficulty: baseOD,
      starRating,
      starRatingNC,
      overallDifficultyNC: transformOD(baseOD, ["NC"]),
      starRatingHT,
      overallDifficultyHT: transformOD(baseOD, ["HT"]),
      validatedNotes,
      validatedSections,
      diffDuration,
    });
  }
  processedDifficulties.sort((a, b) => a.starRating - b.starRating);
  return processedDifficulties;
}

// The difficulties rows, plus the longest difficulty's length (the map's duration)
function difficultyRowsFor(
  processedDifficulties: ProcessedDifficulty[], backgroundUrlByFile: Map<string | null, string>, newVersion: number,
): { diffRows: DifficultyRow[]; maxDuration: number } {
  const diffRows: DifficultyRow[] = [];
  let maxDuration = 0;
  for (const p of processedDifficulties) {
    const { validatedNotes, validatedSections, diffDuration } = p;
    const counted = countedNotes(validatedNotes); // a block counts as one note, and a mine doesn't count
    maxDuration = Math.max(maxDuration, diffDuration);
    diffRows.push({
      id: newDocId(),
      name: p.name,
      starRating: p.starRating,
      starRatingNC: p.starRatingNC,
      starRatingHT: p.starRatingHT,
      overallDifficulty: p.overallDifficulty,
      odNC: p.overallDifficultyNC,
      odHT: p.overallDifficultyHT,
      noteCount: counted.length, // every counted note, of any type
      // The tap and catch counts are split the same way the client splits them (selectionHelpers)
      tapCount: counted.filter((n) => n.type === "tap").length,
      catchCount: counted.filter((n) => n.type === "catch").length,
      holdCount: counted.filter((n) => n.type === "hold").length,
      typingCount: validatedSections.length,
      length: diffDuration,
      notes: validatedNotes,
      typingSections: validatedSections,
      backgroundUrl: backgroundUrlByFile.has(p.originalDiff.backgroundFile)
        ? `${backgroundUrlByFile.get(p.originalDiff.backgroundFile)}?v=${newVersion}` : null,
      // From the notes the server kept, the same way autoDetectCustomKeyFlags reads them
      keyCount: keyCountFor(
        validatedNotes.some((n) => /^[0-9]$/.test(n.key!)),
        validatedNotes.some((n) => n.key === " ")),
    });
  }
  return { diffRows, maxDuration };
}

export { upsertDifficulties, processDifficulties, difficultyRowsFor };
