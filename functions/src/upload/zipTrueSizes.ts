// validateZipSafety only adds up the sizes the zip claims, and JSZip checks them after unpacking
// So a faked header could let a zip bomb through
// Unpacking each entry with a cap at its claimed size means none can exceed the checked limits
import zlib from "zlib";
import type JSZip from "jszip";

// JSZip's internal entry record, missing from its types
interface EntryData {
  compressedContent?: unknown;
  uncompressedSize?: unknown;
  compression?: { magic?: string };
}

const STORE = "\x00\x00";
const DEFLATE = "\x08\x00";

function asBuffer(content: unknown): Buffer | null {
  if (Buffer.isBuffer(content)) return content;
  if (content instanceof Uint8Array) {
    return Buffer.from(content.buffer, content.byteOffset, content.byteLength);
  }
  if (content instanceof ArrayBuffer) return Buffer.from(content);
  return null;
}

// Throws an Error naming the first entry whose real size doesn't match its claim
function assertTrueSizes(zip: JSZip): void {
  for (const [path, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    const data = (entry as unknown as { _data?: EntryData })._data;
    const content = asBuffer(data?.compressedContent);
    const claimed = data?.uncompressedSize;
    if (!content || !Number.isInteger(claimed) || (claimed as number) < 0) {
      throw new Error(`File "${path}" could not be checked`);
    }
    const magic = data!.compression?.magic;
    let real: number;
    if (magic === STORE) {
      real = content.length;
    } else if (magic === DEFLATE) {
      try {
        // One spare byte, so "bigger than claimed" reports as a size, not a buffer error
        real = zlib.inflateRawSync(content, { maxOutputLength: (claimed as number) + 1 }).length;
      } catch {
        throw new Error(`File "${path}" is larger than its zip header says`);
      }
    } else {
      throw new Error(`File "${path}" uses an unsupported compression method`);
    }
    if (real !== claimed) {
      throw new Error(`File "${path}" is larger than its zip header says`);
    }
  }
}

export { assertTrueSizes };
