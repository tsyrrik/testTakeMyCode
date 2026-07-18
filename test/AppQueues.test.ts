import { describe, expect, it } from "vitest";
import {
  createAppQueues,
  reorderKey,
  selectionKey,
} from "../src/queue/createAppQueues.js";
import { InMemoryStorage } from "../src/storage/InMemoryStorage.js";

describe("application queues", () => {
  it("makes a reorder stale when an earlier selection changes the same snapshot", async () => {
    const storage = new InMemoryStorage();
    storage.setSelected(10, true);
    storage.setSelected(20, true);
    storage.bumpLeftRevision();
    storage.bumpRightRevision();

    const queues = createAppQueues(storage);
    queues.mutations.stopTimer();

    const selecting = queues.mutations.enqueue(selectionKey(30), {
      type: "selection",
      id: 30,
      selected: true,
    });
    const reordering = queues.mutations.enqueue(reorderKey(30), {
      type: "reorder",
      movedId: 30,
      anchorId: 10,
      placement: "before",
      baseRevision: storage.rightRevision,
    });

    await queues.mutations.flush();

    await expect(selecting).resolves.toEqual({
      status: "applied",
      result: { type: "selection", result: "selected" },
    });
    await expect(reordering).resolves.toEqual({
      status: "applied",
      result: { type: "reorder", result: "conflict" },
    });
    expect(storage.selectedSnapshot()).toEqual([10, 20, 30]);
    expect(storage.rightRevision).toBe(2);

    await queues.drain();
  });

  it("allows only the first reorder based on a shared revision", async () => {
    const storage = new InMemoryStorage();
    for (const id of [10, 20, 30]) storage.setSelected(id, true);
    storage.bumpRightRevision();

    const queues = createAppQueues(storage);
    queues.mutations.stopTimer();
    const baseRevision = storage.rightRevision;

    const first = queues.mutations.enqueue(reorderKey(30), {
      type: "reorder",
      movedId: 30,
      anchorId: 10,
      placement: "before",
      baseRevision,
    });
    const second = queues.mutations.enqueue(reorderKey(20), {
      type: "reorder",
      movedId: 20,
      anchorId: 30,
      placement: "before",
      baseRevision,
    });

    await queues.mutations.flush();

    await expect(first).resolves.toEqual({
      status: "applied",
      result: { type: "reorder", result: "moved" },
    });
    await expect(second).resolves.toEqual({
      status: "applied",
      result: { type: "reorder", result: "conflict" },
    });
    expect(storage.selectedSnapshot()).toEqual([30, 10, 20]);
    expect(storage.rightRevision).toBe(2);

    await queues.drain();
  });

  it("rejects reorder based on an obsolete right-list revision", async () => {
    const storage = new InMemoryStorage();
    storage.setSelected(10, true);
    storage.setSelected(20, true);
    storage.bumpRightRevision();

    const queues = createAppQueues(storage);
    queues.mutations.stopTimer();

    const result = queues.mutations.enqueue(reorderKey(20), {
      type: "reorder",
      movedId: 20,
      anchorId: 10,
      placement: "before",
      baseRevision: 0,
    });

    await queues.mutations.flush();

    await expect(result).resolves.toEqual({
      status: "applied",
      result: { type: "reorder", result: "conflict" },
    });
    expect(storage.selectedSnapshot()).toEqual([10, 20]);
    expect(storage.rightRevision).toBe(1);

    await queues.drain();
  });
});
