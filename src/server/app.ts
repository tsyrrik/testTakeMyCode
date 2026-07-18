import express, { type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import {
  createAppQueues,
  reorderKey,
  selectionKey,
} from "../queue/createAppQueues.js";
import { InMemoryStorage } from "../storage/InMemoryStorage.js";
import { createReadBatcher, readKey, type ReadQuery } from "./readService.js";

function bodyField(request: Request, field: string): unknown {
  const body: unknown = request.body;
  if (typeof body !== "object" || body === null) return undefined;
  return field in body ? (body as Record<string, unknown>)[field] : undefined;
}

export function createApplication() {
  const app = express();
  const storage = new InMemoryStorage();
  const queues = createAppQueues(storage);
  const reads = createReadBatcher(storage);

  app.disable("x-powered-by");
  app.use(express.json({ limit: "16kb" }));

  app.get("/api/health", (_request, response) => {
    response.json({ status: "ok" });
  });

  const listHandler = (kind: ReadQuery["kind"]) => {
    return async (request: Request, response: Response) => {
      const query =
        typeof request.query.query === "string"
          ? request.query.query.trim()
          : "";
      const cursor =
        typeof request.query.cursor === "string" ? request.query.cursor : null;
      const requestedLimit = Number(request.query.limit ?? 20);

      if (query.length > 32) {
        response
          .status(400)
          .json({ error: "query must be at most 32 characters" });
        return;
      }
      if (!Number.isSafeInteger(requestedLimit) || requestedLimit < 1) {
        response
          .status(400)
          .json({ error: "limit must be a positive integer" });
        return;
      }

      const readRequest: ReadQuery = {
        kind,
        query,
        cursor,
        limit: Math.min(requestedLimit, 20),
      };
      const result = await reads.enqueue(readKey(readRequest), readRequest);
      if (!result.ok) {
        response.status(result.status).json({ error: result.error });
        return;
      }
      response.json(result.page);
    };
  };

  app.get("/api/items", listHandler("left"));
  app.get("/api/selected", listHandler("selected"));

  app.post("/api/items", (request, response) => {
    const id = bodyField(request, "id");
    if (!Number.isSafeInteger(id)) {
      response.status(400).json({ error: "id must be a safe integer" });
      return;
    }
    if (storage.exists(id as number)) {
      response.status(409).json({ error: "id already exists" });
      return;
    }

    void queues.additions.enqueue(id as number, id as number);
    response.status(202).json({ status: "queued", id, flushWithinMs: 10_000 });
  });

  app.put("/api/selection/:id", async (request, response) => {
    const id = Number(request.params.id);
    const selected = bodyField(request, "selected");
    if (!Number.isSafeInteger(id) || typeof selected !== "boolean") {
      response.status(400).json({ error: "invalid selection command" });
      return;
    }

    const outcome = await queues.mutations.enqueue(selectionKey(id), {
      type: "selection",
      id,
      selected,
    });

    if (outcome.status === "failed") {
      response.status(500).json({ error: "mutation batch failed" });
      return;
    }
    if (outcome.status === "superseded") {
      response.status(202).json({ status: "superseded" });
      return;
    }

    const result = outcome.result.result;
    response.status(result === "not_found" ? 404 : 200).json({
      ...outcome.result,
      leftRevision: storage.leftRevision,
      rightRevision: storage.rightRevision,
    });
  });

  app.put("/api/selected/order", async (request, response) => {
    const movedId = bodyField(request, "movedId");
    const anchorId = bodyField(request, "anchorId");
    const placement = bodyField(request, "placement");
    const baseRevision = bodyField(request, "baseRevision");

    if (
      !Number.isSafeInteger(movedId) ||
      !Number.isSafeInteger(anchorId) ||
      (placement !== "before" && placement !== "after") ||
      !Number.isSafeInteger(baseRevision)
    ) {
      response.status(400).json({ error: "invalid reorder command" });
      return;
    }

    const outcome = await queues.mutations.enqueue(
      reorderKey(movedId as number),
      {
        type: "reorder",
        movedId: movedId as number,
        anchorId: anchorId as number,
        placement,
        baseRevision: baseRevision as number,
      },
    );

    if (outcome.status === "failed") {
      response.status(500).json({ error: "mutation batch failed" });
      return;
    }
    if (outcome.status === "superseded") {
      response.status(202).json({ status: "superseded" });
      return;
    }

    const result = outcome.result.result;
    const status =
      result === "conflict"
        ? 409
        : result === "not_found" || result === "invalid_anchor"
          ? 404
          : 200;
    response.status(status).json({
      ...outcome.result,
      rightRevision: storage.rightRevision,
    });
  });

  const clientDirectory = path.resolve(process.cwd(), "dist/client");
  if (fs.existsSync(clientDirectory)) {
    app.use(express.static(clientDirectory));
    app.use((request, response, next) => {
      if (request.method !== "GET" || request.path.startsWith("/api/")) {
        next();
        return;
      }
      response.sendFile(path.join(clientDirectory, "index.html"));
    });
  }

  app.use(
    (error: unknown, _request: Request, response: Response, _next: unknown) => {
      if (
        error instanceof SyntaxError &&
        "type" in error &&
        error.type === "entity.parse.failed"
      ) {
        response
          .status(400)
          .json({ error: "request body contains invalid JSON" });
        return;
      }

      console.error(error);
      response.status(500).json({ error: "internal server error" });
    },
  );

  return {
    app,
    storage,
    queues,
    reads,
    async drain() {
      await Promise.all([queues.drain(), reads.drain()]);
    },
  };
}
