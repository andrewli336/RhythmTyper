// A local folder that stands in for the R2 bucket and answers the few S3 commands the server uses
// A small file beside each one keeps its content type and encoding,
// so a gzipped replay is served as gzip
import fs from "fs/promises";
import path from "path";
import type { RequestHandler } from "express";

interface CommandInput {
  Key: string;
  Body: string | Uint8Array;
  ContentType?: string;
  ContentEncoding?: string;
  Delete: { Objects: { Key: string }[] };
  Prefix?: string;
}

interface DiskStorage {
  dir: string;
  send(command: { input: object }): Promise<unknown>;
  serve(): RequestHandler;
}

function noSuchKey(key: string): Error {
  return Object.assign(new Error(`No such key: ${key}`), { name: "NoSuchKey" });
}

function createDiskStorage(root: string): DiskStorage {
  const dir = path.resolve(root);
  const fileOf = (key: string): string => {
    const file = path.resolve(dir, key);
    if (!file.startsWith(dir + path.sep)) throw new Error(`Key outside the storage folder: ${key}`);
    return file;
  };
  const metaOf = (file: string): string => `${file}.meta.json`;

  async function remove(key: string): Promise<void> {
    const file = fileOf(key);
    await fs.rm(file, { force: true });
    await fs.rm(metaOf(file), { force: true });
  }

  async function list(prefix: string): Promise<string[]> {
    const keys: string[] = [];
    async function walk(at: string): Promise<void> {
      let entries;
      try {
        entries = await fs.readdir(at, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const full = path.join(at, e.name);
        if (e.isDirectory()) await walk(full);
        else if (!e.name.endsWith(".meta.json")) {
          const key = path.relative(dir, full).split(path.sep).join("/");
          if (key.startsWith(prefix)) keys.push(key);
        }
      }
    }
    await walk(dir);
    return keys.sort();
  }

  const handlers: Record<string, (input: CommandInput) => Promise<object>> = {
    async PutObjectCommand({ Key, Body, ContentType, ContentEncoding }) {
      const file = fileOf(Key);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, Body);
      await fs.writeFile(metaOf(file), JSON.stringify({ ContentType, ContentEncoding }));
      return {};
    },
    async GetObjectCommand({ Key }) {
      let bytes;
      try {
        bytes = await fs.readFile(fileOf(Key));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") throw noSuchKey(Key);
        throw error;
      }
      return { Body: { transformToByteArray: async () => new Uint8Array(bytes) } };
    },
    async DeleteObjectCommand({ Key }) {
      await remove(Key);
      return {};
    },
    async DeleteObjectsCommand({ Delete }) {
      for (const { Key } of Delete.Objects) await remove(Key);
      return { Errors: [] };
    },
    async ListObjectsV2Command({ Prefix = "" }) {
      const keys = await list(Prefix);
      return { Contents: keys.map((Key) => ({ Key })), IsTruncated: false };
    },
  };

  return {
    dir,
    async send(command) {
      const handler = handlers[command.constructor.name];
      if (!handler) throw new Error(`Disk storage can't do ${command.constructor.name}`);
      return handler(command.input as CommandInput);
    },
    // Express middleware that serves the folder like the CDN would
    serve() {
      return async (req, res, next) => {
        if (req.method !== "GET" && req.method !== "HEAD") return next();
        let file: string;
        try {
          file = fileOf(decodeURIComponent(req.path.replace(/^\//, "")));
        } catch {
          return res.status(400).end();
        }
        if (file.endsWith(".meta.json")) return res.status(404).end();
        let meta: { ContentType?: string; ContentEncoding?: string } = {};
        try {
          meta = JSON.parse(await fs.readFile(metaOf(file), "utf8"));
        } catch { /* no sidecar, so let express guess the type */ }
        res.set("Access-Control-Allow-Origin", "*");
        if (meta.ContentType) res.type(meta.ContentType);
        if (meta.ContentEncoding) res.set("Content-Encoding", meta.ContentEncoding);
        // Allow dotfiles, because the folder itself usually starts with a dot (.local-storage)
        res.sendFile(file, { dotfiles: "allow" }, (error) => {
          if (error && !res.headersSent) res.status(404).end();
        });
      };
    },
  };
}

export { createDiskStorage };
