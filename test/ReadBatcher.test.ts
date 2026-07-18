import { describe, expect, it, vi } from "vitest";
import { ReadBatcher } from "../src/queue/ReadBatcher.js";

describe("ReadBatcher", () => {
  it("shares one result between identical pending requests", async () => {
    const handler = vi.fn((queries: ReadonlyMap<string, number>) => queries);
    const reads = new ReadBatcher(1_000, handler);

    const first = reads.enqueue("same-query", 42);
    const second = reads.enqueue("same-query", 42);
    await reads.flush();

    await expect(first).resolves.toBe(42);
    await expect(second).resolves.toBe(42);
    expect(handler).toHaveBeenCalledOnce();
    expect(handler.mock.calls[0]![0].size).toBe(1);
    await reads.drain();
  });

  it("also deduplicates a request that arrives during an active read", async () => {
    let release: (() => void) | undefined;
    const blocker = new Promise<void>((resolve) => {
      release = resolve;
    });
    const handler = vi.fn(async (queries: ReadonlyMap<string, number>) => {
      await blocker;
      return queries;
    });
    const reads = new ReadBatcher(1_000, handler);

    const first = reads.enqueue("same-query", 7);
    const flush = reads.flush();
    const second = reads.enqueue("same-query", 7);
    release?.();
    await flush;

    await expect(first).resolves.toBe(7);
    await expect(second).resolves.toBe(7);
    expect(handler).toHaveBeenCalledOnce();
    await reads.drain();
  });
});
