// Uploading a map: validate everything first, then write the R2 files and the rows
import JSZip from "jszip";
import { Buffer } from "buffer";
import type { Request, Response } from "express";
import { pool } from "../db/pool";
import { withTxn } from "../db/txn";
import { AppError, isPostgresError } from "../http/appError";
import type { AuthUserRow } from "../http/auth";
import { s3 } from "../storage/r2";
import { prependActivity, type Activity } from "../db/activity";
import { extractMapMetadata } from "./mapMetadataExtractor";
import { loadStarFormula } from "../formulas/formulas";
import type { MapRow } from "../repos/maps";
import { validateCompressedSize, ZIP_LIMITS } from "../../../shared/zipValidator";
import { generateMapsetId } from "../../../shared/ids";
import {
  VALIDATION_LIMITS,
  autoDetectCustomKeyFlags, validateNoteKeys,
  rebuildRtmWithSortedDifficulties, normalizePreviewTime,
} from "./rtmShared";
import {
  LOCKED_STATUSES, uploadRefusal, statusOfNotes, checkUploadMetadata,
} from "./uploadRules";
import { upsertDifficulties, processDifficulties, difficultyRowsFor } from "./difficultyRows";
import { CDN_BASE, deleteFilesQuietly, deleteKeysQuietly, recordingPut, writeMapsetFiles } from "./uploadFiles";
import { versionHistoryFor, upsertMapRow } from "./mapRow";

interface MapSubmission {
  userId: string;
  userRow: AuthUserRow | null | undefined;
  bytes: unknown;
  updateMapsetId?: string;
  patchNotes?: string;
}

interface MapSubmitted {
  mapsetId: string;
  rtmUrl: string;
  isUpdate: boolean;
  version: number;
  message: string;
}

// An admin's update keeps the map's own mapper in the stored file
async function mapperNameFor(existing: MapRow | null, userId: string, userRow: AuthUserRow | null | undefined): Promise<string | undefined> {
  if (!existing || existing.mapper_id === userId) return userRow!.username;
  const { rows } = await pool.query<{ username: string }>(`SELECT username FROM users WHERE id = $1`, [existing.mapper_id]);
  return rows[0]?.username;
}

// Throws an AppError for a refusal, and anything else it throws is a 500
async function submitMap({ userId, userRow, bytes, updateMapsetId, patchNotes }: MapSubmission): Promise<MapSubmitted> {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
    throw uploadRefusal(400, "Missing RTM file data");
  }
  if (!s3) throw uploadRefusal(503, "Storage not configured");

  let isUpdate = false;
  let existing: MapRow | null = null;
  let currentVersion = 1;
  if (updateMapsetId) {
    const { rows } = await pool.query<MapRow>(
      `SELECT * FROM maps WHERE mapset_id = $1 AND deleted_at IS NULL`, [updateMapsetId]);
    if (!rows.length) {
      throw uploadRefusal(404, "Map not found");
    }
    existing = rows[0];
    const isAdmin = userRow && userRow.is_admin;
    if (existing.mapper_id !== userId && !isAdmin) {
      throw uploadRefusal(403, "Not authorized to update this map");
    }
    if (LOCKED_STATUSES.includes(existing.status)) {
      throw uploadRefusal(400, `Cannot update ${existing.status} maps`);
    }
    isUpdate = true;
    currentVersion = existing.version || 1;
  }

  try {
    validateCompressedSize(bytes.length, ZIP_LIMITS.maxCompressedSize);
  } catch (sizeError) {
    throw uploadRefusal(400, (sizeError as Error).message);
  }
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw uploadRefusal(400, "Invalid RTM file format");
  }
  // A Buffer's memory is a plain ArrayBuffer, never a shared one
  const rtmArrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

  // Parsed once and shared by the metadata extraction, the background scan and the rebuild
  // Reading the file only fails on a bad file, so anything thrown here is the uploader's 400
  let rtmZip: JSZip;
  let extracted: Awaited<ReturnType<typeof extractMapMetadata>>;
  try {
    rtmZip = await JSZip.loadAsync(rtmArrayBuffer, { checkCRC32: false });
    extracted = await extractMapMetadata(rtmArrayBuffer, { zip: rtmZip });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw uploadRefusal(400, (error as Error).message || "Invalid RTM file");
  }
  // Star ratings come after note validation, so they match the notes we store
  const { metadata, audioBlob, backgroundBlobs, rtmSize } = extracted;

  autoDetectCustomKeyFlags(metadata.difficulties);
  validateNoteKeys(metadata.difficulties);

  checkUploadMetadata(metadata, backgroundBlobs);

  const processedDifficulties = await processDifficulties(metadata.difficulties);

  const mapperName = (await mapperNameFor(existing, userId, userRow)) || "Unknown Mapper";

  // Doesn't need R2, so it fails before any file is written
  const sortedRtm = await rebuildRtmWithSortedDifficulties(
    rtmArrayBuffer,
    processedDifficulties.map((d) => ({
      diffId: d.originalDiff.diffId,
      name: d.name,
      starRating: d.starRating,
      starRatingNC: d.starRatingNC,
      starRatingHT: d.starRatingHT,
      filename: d.originalDiff.filename || `${d.originalDiff.diffId}.rtm.json`,
      // The stored file gets the validated difficulty, not the uploaded one
      keptNotes: d.validatedNotes,
      typingSections: d.validatedSections,
      overallDifficulty: d.overallDifficulty,
    })),
    mapperName,
    { zip: rtmZip });

  const srVersion = (await loadStarFormula()).version;

  let mapsetId: string;
  if (isUpdate) {
    mapsetId = updateMapsetId!;
  } else {
    let attempts = 0;
    for (;;) {
      mapsetId = generateMapsetId();
      const { rowCount } = await pool.query(
        `SELECT 1 FROM maps WHERE mapset_id = $1`, [mapsetId]);
      if (!rowCount) break;
      if (++attempts >= 10) throw new Error("Failed to generate unique mapset ID");
    }
  }
  const filePrefixes = [`beatmaps/${mapsetId}/`, `beatmap-images/${mapsetId}/`];
  const writtenKeys = new Set<string>();
  const put = recordingPut(writtenKeys);

  const newVersion = isUpdate ? currentVersion + 1 : 1;
  const rtmKey = `beatmaps/${mapsetId}/v${newVersion}/${mapsetId}.rtm`;
  const rtmUrl = `${CDN_BASE}/${rtmKey}`;
  const validatedBpm = Math.max(VALIDATION_LIMITS.MIN_BPM,
    Math.min(VALIDATION_LIMITS.MAX_BPM, Number(metadata.bpm) || 120));
  const validatedOffset = Math.max(VALIDATION_LIMITS.MIN_OFFSET,
    Math.min(VALIDATION_LIMITS.MAX_OFFSET, Number(metadata.offset) || 0));
  // Not clamped to the difficulty's length, since the client clamps it to the audio
  const validatedPreviewTime = normalizePreviewTime(metadata.previewTime);
  const status = statusOfNotes(metadata.difficulties);
  const versionHistory = versionHistoryFor({ isUpdate, existing, newVersion, patchNotes });

  // An update locks its row again and checks the status again before writing files,
  // and keeps the lock while it writes them
  // The new files go in their own version folder, and the old ones are only deleted after the commit
  try {
    await withTxn(async (c) => {
      if (isUpdate) {
        const { rows: [now] } = await c.query<{ status: string; deleted_at: Date | null }>(
          `SELECT status, deleted_at FROM maps WHERE mapset_id = $1 FOR UPDATE`, [mapsetId]);
        if (!now || now.deleted_at) throw uploadRefusal(404, "Map not found");
        if (LOCKED_STATUSES.includes(now.status)) {
          throw uploadRefusal(400, `Cannot update ${now.status} maps`);
        }
      }

      const { audioPreviewUrl, backgroundUrls, backgroundUrlByFile } = await writeMapsetFiles(put, {
        mapsetId, version: newVersion, audioBlob, backgroundBlobs, rtmZip, rtmKey, sortedRtm,
      });

      const { diffRows, maxDuration } =
        difficultyRowsFor(processedDifficulties, backgroundUrlByFile, newVersion);

      await upsertMapRow(c, {
        mapsetId, metadata, userId, validatedBpm, maxDuration, validatedOffset, validatedPreviewTime,
        status, audioPreviewUrl, backgroundUrls, newVersion, rtmUrl, rtmSize, versionHistory,
      });

      await upsertDifficulties(c, mapsetId, diffRows, srVersion);
      if (isUpdate) {
        await c.query(`DELETE FROM nominations WHERE mapset_id = $1`, [mapsetId]);
      }
    });
  } catch (error) {
    // A new upload's files don't belong to any row yet, and a failed update only drops its own new files
    if (isUpdate) await deleteKeysQuietly(writtenKeys);
    else await deleteFilesQuietly(filePrefixes);
    throw error;
  }
  // Old files this update didn't rewrite
  if (isUpdate) await deleteFilesQuietly(filePrefixes, writtenKeys);

  const activityData: Activity = {
    type: isUpdate ? "map_updated" : "map_submitted",
    mapId: mapsetId,
    mapTitle: metadata.songName || "Unknown Song",
    mapArtist: metadata.artistName || "Unknown Artist",
  };
  if (isUpdate) activityData.version = newVersion;
  // Credited to the map's mapper, the same as in the file
  void prependActivity(existing ? existing.mapper_id : userId, activityData);

  return {
    mapsetId,
    rtmUrl: `${rtmUrl}?v=${newVersion}`,
    isUpdate,
    version: newVersion,
    message: isUpdate ? "Map updated successfully" : "Map uploaded successfully",
  };
}

// Answers its own errors instead of using route()
// Its failures use the { success: false, error } shape
async function submitMapRoute(req: Request, res: Response): Promise<void> {
  const { updateMapsetId, patchNotes } = req.query as { updateMapsetId?: string; patchNotes?: unknown };
  try {
    if (patchNotes !== undefined && typeof patchNotes !== "string") throw uploadRefusal(400, "Invalid patch notes");
    // verifyAuth lets through a token that has no users row
    if (!req.userData) throw uploadRefusal(403, "Unauthorized");
    const result = await submitMap({
      userId: req.auth!.uid, userRow: req.userData, bytes: req.body, updateMapsetId, patchNotes,
    });
    res.json({ success: true, ...result });
  } catch (error) {
    const refused = error instanceof AppError;
    if (!refused) console.error(error);
    res.status(refused ? error.status : 500)
      .json({ success: false, error: (!refused && isPostgresError(error) ? null : (error as Error).message) || "Failed to upload map" });
  }
}

export { submitMapRoute };
