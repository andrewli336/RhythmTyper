// The R2 side of an upload: writing a mapset's files and deleting the ones it dropped
import { Buffer } from "buffer";
import type JSZip from "jszip";
import { CDN_BASE_URL } from "../config";
import { s3, R2_BUCKET, deletePrefix, deleteKeys } from "../storage/r2";
import { PutObjectCommand, type PutObjectCommandInput } from "@aws-sdk/client-s3";
import { BACKGROUND_EXTENSIONS } from "./uploadRules";
import type { BackgroundBlob } from "./mapMetadataExtractor";

type Put = (params: Omit<PutObjectCommandInput, "Bucket"> & { Key: string }) => Promise<void>;

const CDN_BASE = CDN_BASE_URL;

// Best effort only, since a leftover file doesn't hurt anything
async function deleteFilesQuietly(prefixes: string[], keep?: ReadonlySet<string>): Promise<void> {
  for (const prefix of prefixes) {
    try {
      await deletePrefix(prefix, keep);
    } catch (error) {
      console.warn(error);
    }
  }
}

// Best effort too, for the files a failed update wrote
async function deleteKeysQuietly(keys: ReadonlySet<string>): Promise<void> {
  try {
    await deleteKeys([...keys]);
  } catch (error) {
    console.warn(error);
  }
}

// Records every key it writes, so an update can delete whatever it didn't rewrite
function recordingPut(writtenKeys: Set<string>): Put {
  return async (params) => {
    writtenKeys.add(params.Key);
    await s3!.send(new PutObjectCommand({ Bucket: R2_BUCKET, ...params }));
  };
}

// Writes the preview audio, the backgrounds and the rebuilt .rtm, returning the rows' URLs
// Each version gets its own folder, so an update never overwrites the files the live row points at
async function writeMapsetFiles(put: Put, {
  mapsetId, version, audioBlob, backgroundBlobs, rtmZip, rtmKey, sortedRtm,
}: {
  mapsetId: string;
  version: number;
  audioBlob: Blob | null;
  backgroundBlobs: BackgroundBlob[];
  rtmZip: JSZip;
  rtmKey: string;
  sortedRtm: ArrayBuffer;
}): Promise<{ audioPreviewUrl: string | null; backgroundUrls: string[]; backgroundUrlByFile: Map<string | null, string> }> {
  let audioPreviewUrl: string | null = null;
  if (audioBlob) {
    const key = `beatmaps/${mapsetId}/v${version}/preview.mp3`;
    await put({
      Key: key,
      Body: Buffer.from(await audioBlob.arrayBuffer()),
      ContentType: audioBlob.type || "audio/mpeg",
    });
    audioPreviewUrl = `${CDN_BASE}/${key}`;
  }

  const backgroundUrls: string[] = [];
  const backgroundUrlByFile = new Map<string | null, string>();
  if (backgroundBlobs && backgroundBlobs.length > 0) {
    for (let i = 0; i < backgroundBlobs.length; i++) {
      const { filename, blob } = backgroundBlobs[i];
      const key = `beatmaps/${mapsetId}/v${version}/bg_${i}_${filename}`;
      await put({
        Key: key,
        Body: Buffer.from(await blob.arrayBuffer()),
        ContentType: blob.type || "image/jpeg",
        CacheControl: "public, max-age=31536000",
      });
      backgroundUrls.push(`${CDN_BASE}/${key}`);
      backgroundUrlByFile.set(filename, `${CDN_BASE}/${key}`);
    }
  } else {
    // Otherwise fall back to the zip's first image
    const zip = rtmZip;
    const imageFiles = Object.keys(zip.files).filter((f) =>
      BACKGROUND_EXTENSIONS.test(f) && !f.includes("__MACOSX"));
    if (imageFiles.length > 0) {
      const imageFile = imageFiles[0];
      const ext = imageFile.split(".").pop();
      const key = `beatmap-images/${mapsetId}/v${version}/background.${ext}`;
      await put({
        Key: key,
        Body: await zip.files[imageFile].async("nodebuffer"),
        ContentType: `image/${ext}`,
        CacheControl: "public, max-age=31536000",
      });
      backgroundUrls.push(`${CDN_BASE}/${key}`);
    }
  }

  await put({
    Key: rtmKey,
    Body: Buffer.from(sortedRtm),
    ContentType: "application/zip",
  });

  return { audioPreviewUrl, backgroundUrls, backgroundUrlByFile };
}

export { CDN_BASE, deleteFilesQuietly, deleteKeysQuietly, recordingPut, writeMapsetFiles };
