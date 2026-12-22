import type { ModSettings } from "./scoreValidation";

// Negative times are real, from lead-in presses and early hits near 0
// So this only keeps out absurd ones
const MIN_INPUT_TIMESTAMP_MS = -60000;

type ReplayInputType = 'keydown' | 'keyup' | 'freeType';

export interface ReplayInput {
  type: ReplayInputType;
  key: string;
  timestamp: number;
  actualChar?: string | null;
}

type ReplayMetadata = Partial<Record<'version' | 'clientVersion' | 'timestamp' | 'audioOffset' | 'releaseOffset', number | string>> & {
  // The unranked mods' values, which the submit adds once they're checked
  modSettings?: ModSettings;
};

export interface ReplayData {
  inputs: ReplayInput[];
  metadata: ReplayMetadata;
}

function validateReplayInput(raw: unknown): ReplayInput | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const input = raw as Record<string, unknown>;

  if (!['keydown', 'keyup', 'freeType'].includes(input.type as string)) {
    return null;
  }

  if (typeof input.key !== 'string' || input.key.length === 0) {
    return null;
  }

  if (/<[a-zA-Z/][^>]*>/.test(input.key) || /^javascript:/i.test(input.key)) {
    return null; // Could be an XSS attempt
  }

  // Any key the browser reports, as the client records it
  // A key no note or typing section uses judges nothing, and dropping one the client
  // judged would make the server judge a different play
  const sanitizedKey = input.key.substring(0, 50).toLowerCase();

  const timestamp = Number(input.timestamp);
  if (!Number.isFinite(timestamp) || timestamp < MIN_INPUT_TIMESTAMP_MS || timestamp > 1e15) {
    return null; // Not a valid or reasonable timestamp
  }

  const sanitized: ReplayInput = {
    type: input.type as ReplayInputType,
    key: sanitizedKey,
    timestamp: Math.round(timestamp) // Make sure it's whole milliseconds
  };

  if (input.actualChar !== undefined) {
    if (input.actualChar === null) {
      sanitized.actualChar = null;
    } else if (typeof input.actualChar === 'string' && input.actualChar.length === 1) {
      sanitized.actualChar = input.actualChar;
    }
  }

  return sanitized;
}

function validateReplayData(raw: unknown): ReplayData | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const replayData = raw as { inputs?: unknown; metadata?: unknown };

  if (!Array.isArray(replayData.inputs)) {
    return null;
  }

  const sanitizedInputs: ReplayInput[] = [];
  for (const input of replayData.inputs) {
    const sanitized = validateReplayInput(input);
    if (sanitized) {
      sanitizedInputs.push(sanitized);
    }
  }

  if (sanitizedInputs.length === 0 && replayData.inputs.length > 0) {
    return null;
  }

  const sanitizedMetadata: ReplayMetadata = {};
  if (replayData.metadata && typeof replayData.metadata === 'object') {
    const metadata = replayData.metadata as Record<string, unknown>;
    // releaseOffset: the replay judges each release this many ms after its timestamp
    const safeMetadataFields = ['version', 'clientVersion', 'timestamp', 'audioOffset', 'releaseOffset'] as const;
    for (const field of safeMetadataFields) {
      if (field in metadata) {
        const value = metadata[field];
        if (typeof value === 'number' && Number.isFinite(value)) {
          sanitizedMetadata[field] = value;
        } else if (typeof value === 'string' && value.length <= 100) {
          sanitizedMetadata[field] = value.replace(/[<>]/g, '');
        }
      }
    }
  }

  return {
    inputs: sanitizedInputs,
    metadata: sanitizedMetadata
  };
}

export {
  validateReplayData,
};