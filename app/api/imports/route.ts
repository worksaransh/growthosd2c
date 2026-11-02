import type { NextRequest } from "next/server";
import { apiUser, assertCanImport, assertSameOrigin, errorResponse } from "@/lib/imports/api";
import { isImportSource } from "@/lib/imports/catalog";
import { ImportError } from "@/lib/imports/errors";
import { buildPreview } from "@/lib/imports/preview";
import { businessTimeZone, completeUpload, discardImport, startImport } from "@/lib/imports/service";
import {
  MAX_UPLOAD_BYTES,
  MAX_XLSX_BYTES,
  fileKindOf,
  resolveStoredPath,
  saveUpload,
  sniffFile,
  storedPathFor,
} from "@/lib/imports/storage";

export const runtime = "nodejs";

/**
 * Receives a file. The body is the raw file (not multipart) so it can be streamed straight to
 * disk; which source and report it is for travel in the query string.
 */
export async function POST(request: NextRequest) {
  let created: { businessId: string; id: string } | null = null;
  try {
    assertSameOrigin(request);
    const user = await apiUser();
    const query = request.nextUrl.searchParams;

    // An unknown source is turned away by startImport with a clearer message; a known one needs the role's permission first.
    const source = query.get("source") ?? "";
    if (isImportSource(source)) assertCanImport(user, source);

    const fileName = (query.get("fileName") ?? "").trim();
    if (!fileName) throw new ImportError(400, "The file has no name.");
    const kind = fileKindOf(fileName);

    const limit = kind === "xlsx" ? MAX_XLSX_BYTES : MAX_UPLOAD_BYTES;
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > limit) {
      const hint = kind === "xlsx" ? " Export it as a .csv instead; CSVs of any size can be imported." : "";
      throw new ImportError(413, `That file is larger than the ${Math.round(limit / 1024 / 1024)} MB limit.${hint}`);
    }
    if (!request.body) throw new ImportError(400, "No file was received.");

    const row = await startImport({
      businessId: user.businessId,
      userId: user.id,
      source: query.get("source") ?? "",
      sourceName: query.get("sourceName") ?? undefined,
      reportType: query.get("reportType") ?? "",
      fileName,
      fileSize: declared,
    });
    created = { businessId: user.businessId, id: row.id };

    const storagePath = storedPathFor(user.businessId, row.id, kind);
    const absolute = resolveStoredPath(storagePath);
    const { checksum, size } = await saveUpload(request.body, absolute, limit);
    await sniffFile(absolute, kind);

    const preview = await buildPreview({ path: absolute, ext: kind }, { timeZone: await businessTimeZone(user.businessId) }).catch(
      (error: unknown) => {
        throw new ImportError(422, `That file couldn't be read: ${error instanceof Error ? error.message : "unknown problem"}`);
      },
    );

    const state = await completeUpload(user.businessId, row.id, { storagePath, checksum, size, preview });
    return Response.json(state, { status: 201 });
  } catch (error) {
    if (created) await discardImport(created.businessId, created.id).catch(() => undefined);
    return errorResponse(error);
  }
}
