import { ReadBatcher } from "../queue/ReadBatcher.js";
import type { InMemoryStorage } from "../storage/InMemoryStorage.js";
import {
  decodeCursor,
  encodeCursor,
  InvalidCursorError,
  StaleCursorError,
  type CursorKind,
} from "./cursor.js";

interface PageResponse {
  items: { id: number }[];
  nextCursor: string | null;
  hasMore: boolean;
  revision: number;
}

export interface ReadQuery {
  kind: CursorKind;
  query: string;
  cursor: string | null;
  limit: number;
}

export type ReadResult =
  | { ok: true; page: PageResponse }
  | { ok: false; status: 400 | 409; error: string };

function executeRead(storage: InMemoryStorage, request: ReadQuery): ReadResult {
  const revision =
    request.kind === "left" ? storage.leftRevision : storage.rightRevision;
  let afterId: number | null = null;

  try {
    if (request.cursor) {
      afterId = decodeCursor(
        request.cursor,
        request.kind,
        request.query,
        revision,
      ).afterId;
    }
  } catch (error) {
    if (error instanceof StaleCursorError) {
      return { ok: false, status: 409, error: error.message };
    }
    if (error instanceof InvalidCursorError) {
      return { ok: false, status: 400, error: error.message };
    }
    throw error;
  }

  const page =
    request.kind === "left"
      ? storage.getLeftPage(request.query, afterId, request.limit)
      : storage.getSelectedPage(request.query, afterId, request.limit);

  return {
    ok: true,
    page: {
      items: page.items,
      hasMore: page.hasMore,
      revision,
      nextCursor:
        page.hasMore && page.nextAfterId !== null
          ? encodeCursor({
              kind: request.kind,
              afterId: page.nextAfterId,
              revision,
              query: request.query,
            })
          : null,
    },
  };
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

export function createReadBatcher(storage: InMemoryStorage) {
  return new ReadBatcher<ReadQuery, ReadResult>(1_000, async (batch) => {
    const results = new Map<string, ReadResult>();
    for (const [key, request] of batch) {
      results.set(key, executeRead(storage, request));
      await yieldToEventLoop();
    }
    return results;
  }).start();
}

export function readKey(request: ReadQuery): string {
  return [
    request.kind,
    request.query,
    request.cursor ?? "",
    request.limit,
  ].join("|");
}
