// The shared R2 client, or the LOCAL_STORAGE_DIR folder in local development
// Null when neither is set up, and routes then answer 503
import zlib from "zlib";
import { promisify } from "util";
import {
  S3Client, GetObjectCommand, ListObjectsV2Command, DeleteObjectsCommand,
} from "@aws-sdk/client-s3";
import type { RequestHandler } from "express";
import { R2_BUCKET } from "../config";
import { createDiskStorage } from "./diskStorage";

// No size cap, since replays reach 16MB and async zlib doesn't block the server
const gzip: (data: zlib.InputType) => Promise<Buffer> = promisify(zlib.gzip);
const gunzip: (data: zlib.InputType) => Promise<Buffer> = promisify(zlib.gunzip);

type ObjectStore = Pick<S3Client, "send"> & { serve?: () => RequestHandler };

const s3: ObjectStore | null = process.env.R2_ACCOUNT_ID
  ? new S3Client({
      region: "auto",
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY!,
        secretAccessKey: process.env.R2_SECRET_KEY!,
      },
    })
  : process.env.LOCAL_STORAGE_DIR
    ? createDiskStorage(process.env.LOCAL_STORAGE_DIR) as unknown as ObjectStore
    : null;

// Only a missing object counts as "not found"
// Any other failure is our fault and must not reach the client as a 404
function isNoSuchKey(error: unknown): boolean {
  const e = error as { name?: string; Code?: string } | null | undefined;
  return e?.name === "NoSuchKey" || e?.Code === "NoSuchKey";
}

// Null if the object doesn't exist, and any other failure throws
async function fetchReplayDoc(replayId: string): Promise<unknown> {
  let obj;
  try {
    obj = await s3!.send(new GetObjectCommand({
      Bucket: R2_BUCKET, Key: `replays/${replayId}.json.gz` }));
  } catch (error) {
    if (isNoSuchKey(error)) return null;
    throw error;
  }
  const buf = Buffer.from(await obj.Body!.transformToByteArray());
  const unzipped = await gunzip(buf);
  return JSON.parse(unzipped.toString("utf8"));
}

// Deletes everything under a prefix except the keys in `keep`
async function deletePrefix(prefix: string, keep: ReadonlySet<string> | null = null): Promise<void> {
  let token: string | undefined;
  do {
    const list = await s3!.send(new ListObjectsV2Command({
      Bucket: R2_BUCKET, Prefix: prefix, ContinuationToken: token }));
    const keys = (list.Contents || [])
      .filter((o) => !keep || !keep.has(o.Key!))
      .map((o) => ({ Key: o.Key }));
    if (keys.length) {
      await s3!.send(new DeleteObjectsCommand({
        Bucket: R2_BUCKET, Delete: { Objects: keys } }));
    }
    token = list.IsTruncated ? list.NextContinuationToken : undefined;
  } while (token);
}

// 1000 keys per request, which is DeleteObjects' limit, and a key already gone isn't an error
async function deleteKeys(keys: string[]): Promise<number> {
  for (let i = 0; i < keys.length; i += 1000) {
    const { Errors } = await s3!.send(new DeleteObjectsCommand({
      Bucket: R2_BUCKET,
      Delete: { Objects: keys.slice(i, i + 1000).map((Key) => ({ Key })), Quiet: true },
    }));
    if (Errors?.length) throw new Error(`R2 refused ${Errors.length} deletes: ${Errors[0].Key} ${Errors[0].Code}`);
  }
  return keys.length;
}

export { s3, R2_BUCKET, fetchReplayDoc, gzip, deletePrefix, deleteKeys };
