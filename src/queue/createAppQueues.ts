import { BatchQueue } from "./BatchQueue.js";
import type {
  AddResult,
  InMemoryStorage,
  Placement,
  ReorderResult,
  SelectionResult,
} from "../storage/InMemoryStorage.js";

type Mutation =
  | { type: "selection"; id: number; selected: boolean }
  | {
      type: "reorder";
      movedId: number;
      anchorId: number;
      placement: Placement;
      baseRevision: number;
    };

type MutationResult =
  | { type: "selection"; result: SelectionResult }
  | { type: "reorder"; result: ReorderResult | "conflict" };

export interface AppQueues {
  additions: BatchQueue<number, number, AddResult>;
  mutations: BatchQueue<string, Mutation, MutationResult>;
  drain(): Promise<void>;
}

export function selectionKey(id: number): string {
  return `selection:${id}`;
}

export function reorderKey(movedId: number): string {
  return `reorder:${movedId}`;
}

export function createAppQueues(storage: InMemoryStorage): AppQueues {
  const additions = new BatchQueue<number, number, AddResult>(
    10_000,
    (batch) => {
      const results = new Map<number, AddResult>();
      let changed = false;

      for (const [key, id] of batch) {
        const result = storage.add(id);
        results.set(key, result);
        changed ||= result === "created";
      }

      if (changed) storage.bumpLeftRevision();
      return results;
    },
  );

  const mutations = new BatchQueue<string, Mutation, MutationResult>(
    1_000,
    (batch) => {
      const results = new Map<string, MutationResult>();

      for (const [key, mutation] of batch) {
        if (mutation.type === "selection") {
          const result = storage.setSelected(mutation.id, mutation.selected);
          results.set(key, { type: "selection", result });

          if (result === "selected" || result === "deselected") {
            storage.bumpLeftRevision();
            storage.bumpRightRevision();
          }
          continue;
        }

        if (mutation.baseRevision !== storage.rightRevision) {
          results.set(key, { type: "reorder", result: "conflict" });
          continue;
        }

        const result = storage.reorder(
          mutation.movedId,
          mutation.anchorId,
          mutation.placement,
        );
        results.set(key, { type: "reorder", result });
        if (result === "moved") storage.bumpRightRevision();
      }

      return results;
    },
  );

  additions.start();
  mutations.start();

  return {
    additions,
    mutations,
    async drain() {
      await Promise.all([additions.drain(), mutations.drain()]);
    },
  };
}
