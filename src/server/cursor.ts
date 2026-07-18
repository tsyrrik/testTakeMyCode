export type CursorKind = "left" | "selected";

interface CursorPayload {
  kind: CursorKind;
  afterId: number;
  revision: number;
  query: string;
}

export class InvalidCursorError extends Error {}
export class StaleCursorError extends Error {}

export function encodeCursor(payload: CursorPayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeCursor(
  raw: string,
  expectedKind: CursorKind,
  expectedQuery: string,
  expectedRevision: number,
): CursorPayload {
  if (raw.length > 512) throw new InvalidCursorError("Cursor is too long");

  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
  } catch {
    throw new InvalidCursorError("Cursor is malformed");
  }

  if (
    typeof value !== "object" ||
    value === null ||
    !("kind" in value) ||
    !("afterId" in value) ||
    !("revision" in value) ||
    !("query" in value) ||
    value.kind !== expectedKind ||
    !Number.isSafeInteger(value.afterId) ||
    !Number.isSafeInteger(value.revision) ||
    value.query !== expectedQuery
  ) {
    throw new InvalidCursorError("Cursor does not match the request");
  }

  if (value.revision !== expectedRevision) {
    throw new StaleCursorError("List changed while it was being paginated");
  }

  return value as CursorPayload;
}
