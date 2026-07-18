import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApplication } from "../src/server/app.js";

const running: ReturnType<typeof createApplication>[] = [];

async function waitUntil(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (predicate()) return;
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  throw new Error("Request did not reach its queue");
}

afterEach(async () => {
  await Promise.all(
    running.splice(0).map((application) => application.drain()),
  );
});

describe("HTTP API", () => {
  it("returns 400 for malformed JSON", async () => {
    const application = createApplication();
    running.push(application);

    const response = await request(application.app)
      .post("/api/items")
      .set("Content-Type", "application/json")
      .send("{invalid");

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: "request body contains invalid JSON",
    });
  });

  it("serves a 20-item cursor page through the read queue", async () => {
    const application = createApplication();
    running.push(application);

    const pendingResponse = Promise.resolve(
      request(application.app).get("/api/items").query({ limit: 20 }),
    );
    await waitUntil(() => application.reads.size === 1);
    await application.reads.flush();
    const response = await pendingResponse;

    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(20);
    expect(response.body.items[0]).toEqual({ id: 1 });
    expect(response.body.nextCursor).toEqual(expect.any(String));
  });

  it("persists selection and rejects a cursor after the shared list changes", async () => {
    const application = createApplication();
    running.push(application);

    const firstPageRequest = Promise.resolve(
      request(application.app).get("/api/items"),
    );
    await waitUntil(() => application.reads.size === 1);
    await application.reads.flush();
    const firstPage = await firstPageRequest;

    const selectionRequest = Promise.resolve(
      request(application.app)
        .put("/api/selection/12")
        .send({ selected: true }),
    );
    await waitUntil(() => application.queues.mutations.size === 1);
    await application.queues.mutations.flush();
    expect((await selectionRequest).status).toBe(200);

    const selectedRequest = Promise.resolve(
      request(application.app).get("/api/selected"),
    );
    await waitUntil(() => application.reads.size === 1);
    await application.reads.flush();
    const selected = await selectedRequest;
    expect(selected.body.items).toEqual([{ id: 12 }]);

    const staleRequest = Promise.resolve(
      request(application.app)
        .get("/api/items")
        .query({ cursor: firstPage.body.nextCursor }),
    );
    await waitUntil(() => application.reads.size === 1);
    await application.reads.flush();
    expect((await staleRequest).status).toBe(409);
  });
});
