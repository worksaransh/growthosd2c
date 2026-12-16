import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { apiUser, assertImportAccess, errorResponse } from "@/lib/imports/api";
import { csvLine } from "@/lib/imports/csv-out";
import { findImport } from "@/lib/imports/service";
import type { Preview } from "@/lib/imports/types";

export const runtime = "nodejs";

const PAGE = 1000;

/**
 * The rows that were rejected (invalid or duplicate), as a CSV: the row number in the original file,
 * why it was rejected, then the row's own values. Streamed a page at a time, so a large file's errors
 * never sit in memory all at once.
 */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/imports/[id]/errors">) {
  try {
    const user = await apiUser();
    const { id } = await ctx.params;
    await assertImportAccess(user, id);
    const row = await findImport(user.businessId, id);
    const headers = ((row.preview as unknown as Preview | null)?.columns ?? []).map((column) => column.header);

    const encoder = new TextEncoder();
    let cursor: string | undefined;
    let started = false;

    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (!started) {
          started = true;
          // The byte-order mark makes Excel open the file as UTF-8.
          controller.enqueue(encoder.encode("﻿" + csvLine(["Row", "Problem", ...headers])));
          return;
        }
        const page = await db.rawRecord.findMany({
          where: { importId: id, status: { in: ["invalid", "duplicate"] } },
          orderBy: { rowNumber: "asc" },
          take: PAGE,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        });
        if (page.length === 0) {
          controller.close();
          return;
        }
        cursor = page[page.length - 1].id;
        const lines = page.map((record) => {
          const stored = record.rawJson as Record<string, unknown>;
          return csvLine([record.rowNumber, record.errorReason, ...headers.map((header) => stored[header])]);
        });
        controller.enqueue(encoder.encode(lines.join("")));
      },
    });

    const base = row.fileName.replace(/\.[^.]+$/, "").replace(/[^\w.\- ]+/g, "_") || "import";
    return new Response(stream, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${base}-rejected-rows.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
