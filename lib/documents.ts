export type ManagedDocument = {
  id: string;
  filename: string;
  content_type: string | null;
  status: string;
  documents_indexed: number;
  created_at: string;
  updated_at: string;
};

type DocumentListResponse = {
  items: ManagedDocument[];
  limit: number;
  offset: number;
};

export type TextPreview = {
  text: string;
  truncated: boolean;
};

export class ApiError extends Error {
  documentId?: string;

  constructor(message: string, documentId?: string) {
    super(message);
    this.name = "ApiError";
    this.documentId = documentId;
  }
}

const API_BASE = "/api/backend";
const PREVIEWABLE_CONTENT_TYPES = new Set([
  "application/pdf",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/plain",
]);

export function canPreviewDocument(document: ManagedDocument): boolean {
  const contentType = document.content_type?.split(";", 1)[0].trim().toLowerCase();
  return contentType !== undefined && PREVIEWABLE_CONTENT_TYPES.has(contentType);
}

export function documentContentUrl(
  documentId: string,
  download = false,
): string {
  const path = `${API_BASE}/documents/${encodeURIComponent(documentId)}/content`;
  return download ? `${path}?download=true` : path;
}

export async function getTextPreview(
  documentId: string,
  signal?: AbortSignal,
): Promise<TextPreview> {
  const response = await fetch(
    `${API_BASE}/documents/${encodeURIComponent(documentId)}/text-preview`,
    { cache: "no-store", signal },
  );
  if (!response.ok) {
    return throwApiError(response);
  }
  return response.json() as Promise<TextPreview>;
}

async function throwApiError(response: Response): Promise<never> {
  let payload: { detail?: string | { message?: string; document_id?: string } } | null =
    null;

  try {
    payload = await response.json();
  } catch {
    // Proxies can return non-JSON errors; the HTTP status still gives useful context.
  }

  const detail = payload?.detail;
  if (typeof detail === "string") {
    throw new ApiError(detail);
  }
  if (detail && typeof detail === "object") {
    throw new ApiError(
      detail.message ?? `Request failed (${response.status}).`,
      detail.document_id,
    );
  }
  throw new ApiError(`Request failed (${response.status}).`);
}

export async function listDocuments(
  limit: number,
  offset: number,
  signal?: AbortSignal,
): Promise<DocumentListResponse> {
  const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  const response = await fetch(`${API_BASE}/documents?${query}`, {
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    return throwApiError(response);
  }
  return response.json() as Promise<DocumentListResponse>;
}

export async function uploadDocument(file: File): Promise<ManagedDocument> {
  const body = new FormData();
  body.append("file", file);

  const response = await fetch(`${API_BASE}/documents`, {
    method: "POST",
    body,
  });
  if (!response.ok) {
    return throwApiError(response);
  }
  return response.json() as Promise<ManagedDocument>;
}

export async function deleteDocument(documentId: string): Promise<void> {
  const response = await fetch(
    `${API_BASE}/documents/${encodeURIComponent(documentId)}`,
    { method: "DELETE" },
  );
  if (!response.ok) {
    return throwApiError(response);
  }
}

export async function renameDocument(
  documentId: string,
  filename: string,
): Promise<ManagedDocument> {
  const response = await fetch(
    `${API_BASE}/documents/${encodeURIComponent(documentId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename }),
    },
  );
  if (!response.ok) {
    return throwApiError(response);
  }
  return response.json() as Promise<ManagedDocument>;
}

export async function retryDocument(documentId: string): Promise<ManagedDocument> {
  const response = await fetch(
    `${API_BASE}/documents/${encodeURIComponent(documentId)}/retry`,
    { method: "POST" },
  );
  if (!response.ok) {
    return throwApiError(response);
  }
  return response.json() as Promise<ManagedDocument>;
}
