// Browser-side calls to the import API.
import type { ImportState } from "@/lib/imports/state";
import type { ColumnMap, DateOrder, ImportStrategy } from "@/lib/imports/types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const UNREACHABLE = "Couldn't reach the server. Check that the app is still running, then try again.";

function readError(status: number, text: string): ApiError {
  let message = `The request failed (${status}).`;
  try {
    const body = JSON.parse(text) as { error?: unknown };
    if (typeof body.error === "string") message = body.error;
  } catch {
    // not JSON; keep the generic message
  }
  return new ApiError(status, message);
}

async function call<T>(method: "GET" | "POST" | "PUT", url: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, UNREACHABLE);
  }
  const text = await response.text();
  if (!response.ok) throw readError(response.status, text);
  return JSON.parse(text) as T;
}

export type MappingEdit = {
  fields?: ColumnMap;
  dateOrders?: Record<string, DateOrder>;
  headerRow?: number;
  sheetName?: string;
};

export const importApi = {
  get: (id: string) => call<ImportState>("GET", `/api/imports/${id}`),
  saveMapping: (id: string, edit: MappingEdit) => call<ImportState>("PUT", `/api/imports/${id}/mapping`, edit),
  validate: (id: string) => call<ImportState>("POST", `/api/imports/${id}/validate`),
  confirm: (id: string, choice: { strategy: ImportStrategy; saveMapping: boolean }) =>
    call<ImportState>("POST", `/api/imports/${id}/confirm`, choice),
  cancel: (id: string) => call<{ ok: true }>("POST", `/api/imports/${id}/cancel`),
  rollback: (id: string) => call<{ ok: true }>("POST", `/api/imports/${id}/rollback`),
};

export type UploadArgs = {
  file: File;
  source: string;
  sourceName?: string;
  reportType: string;
  onProgress: (loaded: number, total: number) => void;
  signal: AbortSignal;
};

/** Sends the raw file as the request body (XMLHttpRequest, because fetch can't report upload progress). */
export function uploadFile({ file, source, sourceName, reportType, onProgress, signal }: UploadArgs): Promise<ImportState> {
  return new Promise((resolve, reject) => {
    const query = new URLSearchParams({ source, reportType, fileName: file.name });
    if (sourceName) query.set("sourceName", sourceName);

    const request = new XMLHttpRequest();
    request.open("POST", `/api/imports?${query}`);
    request.setRequestHeader("content-type", file.type || "application/octet-stream");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded, event.total);
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        try {
          resolve(JSON.parse(request.responseText) as ImportState);
        } catch {
          reject(new ApiError(request.status, "The server's reply couldn't be read. Please try again."));
        }
        return;
      }
      reject(readError(request.status, request.responseText));
    };
    request.onerror = () => reject(new ApiError(0, UNREACHABLE));
    request.onabort = () => reject(new DOMException("The upload was cancelled.", "AbortError"));

    if (signal.aborted) {
      reject(new DOMException("The upload was cancelled.", "AbortError"));
      return;
    }
    signal.addEventListener("abort", () => request.abort(), { once: true });
    request.send(file);
  });
}
