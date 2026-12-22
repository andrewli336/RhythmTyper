// Zip bomb limits, shared so the client can reject early
// The server is what actually enforces them

interface ZipLimits {
  maxCompressedSize: number;
  maxDecompressedSize: number;
  maxFileSize: number;
  maxFileCount: number;
}

// The part of a JSZip archive this reads: its entries, without decompressing anything
interface ZipEntries {
  files: Record<string, { dir: boolean; _data?: { uncompressedSize?: number } }>;
}

const ZIP_LIMITS: ZipLimits = {
  maxCompressedSize: 50 * 1024 * 1024,      // 50MB
  maxDecompressedSize: 200 * 1024 * 1024,   // 200MB total, generous for real maps
  maxFileSize: 100 * 1024 * 1024,           // 100MB per file, leaving room for big videos
  // A fully keysounded map needs one hitsound file per note
  maxFileCount: 2000
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Checks the headers before decompressing anything, and throws past a limit
function validateZipSafety(zip: ZipEntries): { fileCount: number; totalUncompressedSize: number; limits: ZipLimits } {
  const limits = ZIP_LIMITS;

  let fileCount = 0;
  let totalUncompressedSize = 0;

  // JSZip has the uncompressed sizes in the entry metadata, so we don't need to decompress
  for (const [path, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;

    fileCount++;

    if (fileCount > limits.maxFileCount) {
      throw new Error(
        `Too many files (${fileCount} exceeds limit of ${limits.maxFileCount})`
      );
    }

    // JSZip keeps this in _data.uncompressedSize for compressed entries
    const uncompressedSize = entry._data?.uncompressedSize || 0;

    if (uncompressedSize > limits.maxFileSize) {
      throw new Error(
        `File "${path}" uncompressed size (${formatBytes(uncompressedSize)}) ` +
        `exceeds limit of ${formatBytes(limits.maxFileSize)}`
      );
    }

    totalUncompressedSize += uncompressedSize;
  }

  if (totalUncompressedSize > limits.maxDecompressedSize) {
    throw new Error(
      `Total uncompressed size (${formatBytes(totalUncompressedSize)}) ` +
      `exceeds limit of ${formatBytes(limits.maxDecompressedSize)}`
    );
  }

  return {
    fileCount, totalUncompressedSize, limits
  };
}

// Rejects uploads that are too big before we load them
function validateCompressedSize(size: number, maxSize: number = ZIP_LIMITS.maxCompressedSize): void {
  if (size > maxSize) {
    throw new Error(
      `File too large: ${formatBytes(size)} exceeds limit of ${formatBytes(maxSize)}`
    );
  }
}

export { ZIP_LIMITS, validateCompressedSize, validateZipSafety };
