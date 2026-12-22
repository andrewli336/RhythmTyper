// The checks an uploaded .rtm must pass before anything is stored
import { AppError } from "../http/appError";
import { customFeatures } from "../../../shared/noteKinds";
import {
  VALID_LANGUAGES, VALIDATION_LIMITS, sanitizeMapText, type RawNote,
} from "./rtmShared";
import type { BackgroundBlob, ExtractedMetadata } from "./mapMetadataExtractor";

// A hand-made .rtm can name any image, so we only accept these formats
const BACKGROUND_EXTENSIONS = /\.(jpe?g|png|webp)$/i;

const LOCKED_STATUSES: readonly string[] = ["ranked", "qualified", "loved"];

// An AppError with no code, since the upload answers failures in its own { success: false } shape
function uploadRefusal(status: number, message: string): AppError {
  return new AppError(undefined, status, message);
}

// Ignores the previous status, or a map that dropped its custom features would stay custom
function statusOfNotes(difficulties: { notes?: RawNote[] | null }[]): "custom" | "unranked" {
  const isCustom = difficulties.some((d) => customFeatures(d.notes || []).custom);
  return isCustom ? "custom" : "unranked";
}

// Checked after names are cleaned up
// Otherwise two names that differ only in removed characters would be saved onto the same row
function difficultyNameError(difficulties: { name?: string | null }[]): string | null {
  const names = difficulties.map((d) => sanitizeMapText(d.name));
  if (names.some((n) => !n)) return "Every difficulty must have a name";
  const lowered = names.map((n) => String(n).toLowerCase());
  if (new Set(lowered).size !== lowered.length) {
    return "Map cannot have multiple difficulties with the same name";
  }
  return null;
}

// In the order the upload checks them
function checkUploadMetadata(metadata: ExtractedMetadata, backgroundBlobs: BackgroundBlob[]): void {
  if (metadata.language && !VALID_LANGUAGES.has(metadata.language)) {
    throw uploadRefusal(400, `Invalid language "${metadata.language}". Must be one of: ${[...VALID_LANGUAGES].join(", ")}`);
  }
  if (!metadata.difficulties || metadata.difficulties.length === 0) {
    throw uploadRefusal(400, "Map must have at least one difficulty");
  }
  if (metadata.difficulties.length > VALIDATION_LIMITS.MAX_DIFFICULTIES) {
    throw uploadRefusal(400, `Too many difficulties (${metadata.difficulties.length}). Maximum allowed: ${VALIDATION_LIMITS.MAX_DIFFICULTIES}`);
  }
  const nameError = difficultyNameError(metadata.difficulties);
  if (nameError) throw uploadRefusal(400, nameError);
  if (metadata.missingAudio.length) {
    const { audioFile } = metadata.missingAudio[0];
    throw uploadRefusal(400, `Audio file "${audioFile}" is missing from the map`);
  }
  const badBackground = backgroundBlobs.find(({ filename }) => !BACKGROUND_EXTENSIONS.test(filename));
  if (badBackground) {
    throw uploadRefusal(400, `Background "${badBackground.filename}" is not a supported image. Use JPG, PNG or WebP.`);
  }
}

export {
  BACKGROUND_EXTENSIONS, LOCKED_STATUSES, uploadRefusal, statusOfNotes,
  checkUploadMetadata,
};
