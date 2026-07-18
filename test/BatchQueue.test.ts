import { describe, expect, it, vi } from "vitest";
import { BatchQueue } from "../src/queue/BatchQueue.js";

describe("BatchQueue", () => {
  it("flushes accumulated values on the configured interval", async () => {
    vi.useFakeTimers();
    try {
      const handler = vi.fn((batch: ReadonlyMap<number, number>) => batch);
      const queue = new BatchQueue(1_000, handler).start();
      const result = queue.enqueue(1, 42);

      await vi.advanceTimersByTimeAsync(999);
      expect(handler).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      await expect(result).resolves.toEqual({
        status: "applied",
        result: 42,
      });
      expect(handler).toHaveBeenCalledOnce();

      await queue.drain();
    } finally {
      vi.useRealTimers();
    }
  });

  it("deduplicates by key and keeps the last value", async () => {
    const handler = vi.fn((batch: ReadonlyMap<number, string>) => {
      return new Map([...batch].map(([key, value]) => [key, value.length]));
    });
    const queue = new BatchQueue(1_000, handler);

    const first = queue.enqueue(1, "old");
    const second = queue.enqueue(1, "latest");
    await queue.flush();

    await expect(first).resolves.toEqual({ status: "superseded" });
    await expect(second).resolves.toEqual({ status: "applied", result: 6 });
    expect(handler).toHaveBeenCalledOnce();
    expect([...handler.mock.calls[0]![0].values()]).toEqual(["latest"]);
  });

  it("puts work received during a flush into the next batch", async () => {
    let releaseFirstFlush: (() => void) | undefined;
    const firstFlushBlocked = new Promise<void>((resolve) => {
      releaseFirstFlush = resolve;
    });
    const batches: number[][] = [];

    const queue = new BatchQueue<number, number, number>(
      1_000,
      async (batch) => {
        batches.push([...batch.keys()]);
        if (batches.length === 1) await firstFlushBlocked;
        return new Map([...batch].map(([key, value]) => [key, value]));
      },
    );

    const first = queue.enqueue(1, 1);
    const runningFlush = queue.flush();
    const second = queue.enqueue(2, 2);

    releaseFirstFlush?.();
    await runningFlush;
    expect(batches).toEqual([[1]]);

    await queue.flush();
    await expect(first).resolves.toEqual({ status: "applied", result: 1 });
    await expect(second).resolves.toEqual({ status: "applied", result: 2 });
    expect(batches).toEqual([[1], [2]]);
  });

  it("drains work added while a flush was active", async () => {
    let releaseFirstFlush: (() => void) | undefined;
    const blocker = new Promise<void>((resolve) => {
      releaseFirstFlush = resolve;
    });
    let calls = 0;

    const queue = new BatchQueue<number, number, number>(
      1_000,
      async (batch) => {
        calls += 1;
        if (calls === 1) await blocker;
        return new Map([...batch].map(([key, value]) => [key, value]));
      },
    );

    void queue.enqueue(1, 1);
    const runningFlush = queue.flush();
    const second = queue.enqueue(2, 2);
    const draining = queue.drain();

    releaseFirstFlush?.();
    await runningFlush;
    await draining;

    await expect(second).resolves.toEqual({ status: "applied", result: 2 });
    expect(calls).toBe(2);
    expect(() => queue.enqueue(3, 3)).toThrow("shutting down");
  });
});
