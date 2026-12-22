// Compresses large outgoing JSON bodies with gzip, and the server's express.json() unpacks them
// Browsers without CompressionStream send them uncompressed

// Below this gzip doesn't save anything (a median replay body is ~26KB, other POSTs under ~3KB)
const MIN_COMPRESS_BYTES = 4096;

// Only string bodies, since binary uploads are already compressed and their routes use express.raw
export async function maybeGzipBody<B>(body: B, headers: Record<string, string> = {}): Promise<{ body: B | ArrayBuffer; headers: Record<string, string> }> {
  if (typeof body !== 'string') return { body, headers };
  if (typeof CompressionStream === 'undefined') return { body, headers };

  // If a caller set its own encoding, the body is theirs
  const alreadyEncoded = Object.keys(headers).some(
    (key) => key.toLowerCase() === 'content-encoding'
  );
  if (alreadyEncoded) return { body, headers };

  const bytes = new TextEncoder().encode(body);
  if (bytes.byteLength < MIN_COMPRESS_BYTES) return { body, headers };

  try {
    const stream = new Blob([bytes])
      .stream()
      .pipeThrough(new CompressionStream('gzip'));

    // Collected into an ArrayBuffer instead of sent as a stream
    // A stream body needs duplex:'half', which Safari and Firefox lack, and it can't be
    // read again when fetchWithRetry retries
    const compressed = await new Response(stream).arrayBuffer();

    return {
      body: compressed,
      // Content-Type stays application/json, since body-parser only inflates what it parses
      headers: { ...headers, 'Content-Encoding': 'gzip' },
    };
  } catch (error) {
    console.warn(error);
    return { body, headers };
  }
}
