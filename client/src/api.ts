export interface Item {
  id: number;
}

export interface PageResponse {
  items: Item[];
  nextCursor: string | null;
  hasMore: boolean;
  revision: number;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const body = (await response.json()) as T | { error?: string };
  if (!response.ok) {
    const message =
      "error" in (body as object) &&
      typeof (body as { error?: unknown }).error === "string"
        ? (body as { error: string }).error
        : `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status);
  }
  return body as T;
}

export function getPage(
  kind: "left" | "selected",
  query: string,
  cursor: string | null,
): Promise<PageResponse> {
  const params = new URLSearchParams({ query, limit: "20" });
  if (cursor) params.set("cursor", cursor);
  const endpoint = kind === "left" ? "/api/items" : "/api/selected";
  return request<PageResponse>(`${endpoint}?${params}`);
}

export function addItem(
  id: number,
): Promise<{ status: string; flushWithinMs: number }> {
  return request("/api/items", {
    method: "POST",
    body: JSON.stringify({ id }),
  });
}

export function setSelection(id: number, selected: boolean): Promise<unknown> {
  return request(`/api/selection/${id}`, {
    method: "PUT",
    body: JSON.stringify({ selected }),
  });
}

export function reorderSelected(command: {
  movedId: number;
  anchorId: number;
  placement: "before" | "after";
  baseRevision: number;
}): Promise<unknown> {
  return request("/api/selected/order", {
    method: "PUT",
    body: JSON.stringify(command),
  });
}
