// A submit's steps before the transaction, which hold no lock
// So the transaction checks the map's status again once it has the lock (priorState.lockMapForPlay)
import { pool } from "../../db/pool";
import { newDocId } from "../../db/ids";
import { s3, R2_BUCKET, gzip } from "../../storage/r2";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { calculatePP } from "../../formulas/formulas";
import { httpError } from "../../http/appError";
import { unrankedPPParams } from "../unrankedPP";
import {
  performSimpleValidation, exceedsUnboardedCeiling, modZeroesPP, type ModSettings,
} from "../scoreValidation";
import type { MapStatus } from "../../../../shared/mapStatus";
import type { FileNote, Judgments, TypingSection } from "../../../../shared/types";
import type { ReplayData } from "../replayValidation";

// The map and difficulty a play was submitted on, as loadPlayDifficulty reads them
export interface PlayDifficulty {
  mapset_id: string;
  song_name: string;
  artist_name: string;
  status: MapStatus;
  status_since: Date;
  diff_id: string;
  overall_difficulty: number | null;
  star_rating: number | null;
  star_rating_nc: number | null;
  star_rating_ht: number | null;
  length_seconds: number | null;
  notes: FileNote[] | null;
  typing_sections: TypingSection[];
}

// --- Map and difficulty, where the server's status is the one that counts ---
async function loadPlayDifficulty(mapId: string, difficultyName: string): Promise<PlayDifficulty> {
  // The difficulty's columns come back null when the LEFT JOIN doesn't find one
  const mapRes = await pool.query<Omit<PlayDifficulty, "diff_id"> & { diff_id: string | null }>(
    `SELECT m.mapset_id, m.song_name, m.artist_name, m.status, m.status_since,
            d.id AS diff_id, d.overall_difficulty, d.star_rating,
            d.star_rating_nc, d.star_rating_ht,
            d.length_seconds, d.notes, d.typing_sections
     FROM maps m
     LEFT JOIN difficulties d ON d.mapset_id = m.mapset_id AND d.name = $2
     WHERE m.mapset_id = $1 AND m.deleted_at IS NULL`, [mapId, difficultyName]);
  if (!mapRes.rows.length) {
    throw httpError(404, `Map not found in database: ${mapId}`);
  }
  const d = mapRes.rows[0];
  if (!d.diff_id) {
    throw httpError(404, `Difficulty "${difficultyName}" not found for map ${mapId}`);
  }
  return d as PlayDifficulty;
}

// --- Anti-cheat, on every map with a board, and a failure blocks the submit ---
// Loved and qualified boards too, or an impossible score could take #1 there
function checkPlay({
  d, mods, score, maxCombo, judgments, hasBoard, isRanked, replayData,
  userId, mapId, difficultyName,
}: {
  d: PlayDifficulty;
  mods: string[];
  score: number;
  maxCombo: number;
  judgments: Judgments;
  hasBoard: boolean;
  isRanked: boolean;
  replayData: ReplayData | null | undefined;
  userId: string;
  mapId: string;
  difficultyName: string;
}): void {
  if (hasBoard) {
    const validation = performSimpleValidation(
      // After parsing (parseSubmittedScore), catch counts are missing, not null
      { score, maxCombo, judgmentCounts: judgments as Partial<Record<keyof Judgments, number>> },
      { notes: d.notes, typingSections: d.typing_sections, starRating: d.star_rating },
      mods);
    if (!validation.isValid) {
      console.warn({ refused: "invalid score", userId, mapId, difficultyName, errors: validation.errors });
      throw httpError(400, "Invalid score submission");
    }
    if (isRanked && !replayData) throw httpError(400, "Replay data required for ranked maps");
  } else if (exceedsUnboardedCeiling(score, {
    notes: d.notes, typingSections: d.typing_sections, starRating: d.star_rating,
  }, mods)) {
    console.warn({ refused: "score over the unboarded ceiling", userId, mapId, difficultyName, score });
    throw httpError(400, "Invalid score submission");
  }
}

// --- PP ------------------------------------------------------------------
// A play without a board was always accepted, so a pp failure there stores NULL instead
// Unranked-mod plays count as having no board
async function playPP({
  d, actualOD, mods, modSettings, unranked, hasBoard, accuracy, judgments, isFailed,
}: {
  d: PlayDifficulty;
  actualOD: number;
  mods: string[];
  modSettings: ModSettings | null;
  unranked: boolean;
  hasBoard: boolean;
  accuracy: number;
  judgments: Judgments;
  isFailed: boolean;
}): Promise<{ calculatedPP: number | null; ppVersion: string | null }> {
  let calculatedPP: number | null = null;
  let ppVersion: string | null = null;
  try {
    const ppParams = unranked
      ? unrankedPPParams({
        notes: d.notes, typingSections: d.typing_sections, overallDifficulty: actualOD, mods, modSettings,
      })
      : { notes: d.notes, typingSections: d.typing_sections, overallDifficulty: actualOD, mods };
    if (ppParams) {
      const ppResult = await calculatePP({ ...ppParams, accuracy, judgments });
      calculatedPP = ppResult.pp;
      ppVersion = ppResult.version;
    }
  } catch (error) {
    if (hasBoard) throw new Error(`PP calculation failed: ${(error as Error).message}`);
    console.error(error);
  }
  // The pp recalc applies the same rules from scores.failed
  if (calculatedPP !== null && modZeroesPP(mods, judgments, isFailed)) calculatedPP = 0;
  return { calculatedPP, ppVersion };
}

// --- Replay upload, before the transaction --------------------------------
// Every play's replay is kept, because a recalc moves every play and any can climb later
async function uploadReplay({ replayData, userId, mapId, difficultyName }: {
  replayData: ReplayData | null | undefined;
  userId: string;
  mapId: string;
  difficultyName: string;
}): Promise<string | null> {
  let replayId: string | null = null;
  if (replayData) {
    replayId = newDocId();
    if (s3) {
      await s3.send(new PutObjectCommand({
        Bucket: R2_BUCKET,
        Key: `replays/${replayId}.json.gz`,
        Body: await gzip(JSON.stringify({
          id: replayId, userId, mapId, difficultyName, replayData,
          createdAt: new Date().toISOString(),
        })),
        ContentType: "application/json",
        ContentEncoding: "gzip",
      }));
    }
  }
  return replayId;
}

export { loadPlayDifficulty, checkPlay, playPP, uploadReplay };
