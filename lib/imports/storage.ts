import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, open, rm } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { ImportError } from "./errors";

const MB = 1024 * 1024;

export const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_MB ?? 200) * MB;
// .xlsx files are read into memory whole, so they get a lower cap than streamed CSVs.
export const MAX_XLSX_BYTES = 50 * MB;

/** Uploaded files live outside public/, under one folder per business and import. */
export function uploadRoot(): string {
  // Runtime data, not part of the build: keep the bundler from tracing the whole project because of this path.
  return path.resolve(/*turbopackIgnore: true*/ process.env.UPLOAD_DIR ?? path.join(process.cwd(), "uploads"));
}

export type FileKind = "csv" | "xlsx";

/** Maps an uploaded file name to how it will be read, or throws an explanation the user can act on. */
export function fileKindOf(fileName: string): FileKind {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === ".xlsx") return "xlsx";
  if (ext === ".csv" || ext === ".tsv" || ext === ".txt") return "csv";
  if (ext === ".xls") {
    throw new ImportError(415, "Old .xls files can't be read. Open it in Excel and save it as .xlsx or .csv, then upload that.");
  }
  throw new ImportError(415, "Only .csv and .xlsx files can be imported.");
}

/** Stored paths are relative to the upload root, so the folder can be moved without touching the database. */
export function storedPathFor(businessId: string, importId: string, kind: FileKind): string {
  return path.posix.join(businessId, importId, `original.${kind}`);
}

/** Turns a stored relative path back into an absolute one, refusing anything that escapes the upload root. */
export function resolveStoredPath(relative: string): string {
  const root = uploadRoot();
  const absolute = path.resolve(root, relative);
  if (!absolute.startsWith(root + path.sep)) throw new Error("Stored file path is outside the upload folder.");
  return absolute;
}

export async function removeImportFiles(businessId: string, importId: string): Promise<void> {
  const dir = resolveStoredPath(path.posix.join(businessId, importId));
  await rm(dir, { recursive: true, force: true });
}

/** Streams a request body to disk while hashing it and enforcing the size cap, never holding the file in memory. */
export async function saveUpload(
  body: ReadableStream<Uint8Array>,
  destination: string,
  maxBytes: number,
): Promise<{ checksum: string; size: number }> {
  await mkdir(path.dirname(destination), { recursive: true });

  const hash = createHash("sha256");
  let size = 0;
  const meter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      size += chunk.length;
      if (size > maxBytes) {
        callback(new ImportError(413, `That file is larger than the ${Math.round(maxBytes / MB)} MB limit.`));
        return;
      }
      hash.update(chunk);
      callback(null, chunk);
    },
  });

  await pipeline(Readable.fromWeb(body as unknown as WebReadableStream<Uint8Array>), meter, createWriteStream(destination));
  return { checksum: hash.digest("hex"), size };
}

/** Rejects files whose contents don't match what their extension claims. */
export async function sniffFile(filePath: string, kind: FileKind): Promise<void> {
  const handle = await open(filePath, "r");
  try {
    const buffer = Buffer.alloc(8192);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const head = buffer.subarray(0, bytesRead);
    if (bytesRead === 0) throw new ImportError(422, "The file is empty.");

    if (kind === "xlsx") {
      // An .xlsx file is a zip archive.
      if (head[0] !== 0x50 || head[1] !== 0x4b) {
        throw new ImportError(415, "That doesn't look like a real .xlsx file. (Is it a renamed .xls or .csv?)");
      }
      return;
    }

    const utf16 = (head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0xfe && head[1] === 0xff);
    if (!utf16 && head.includes(0)) {
      throw new ImportError(415, "That doesn't look like a text file. A .csv must be plain text.");
    }
  } finally {
    await handle.close();
  }
}
