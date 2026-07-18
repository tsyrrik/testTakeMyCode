export type BatchHandler<K, V, R> = (
  batch: ReadonlyMap<K, V>,
) => Promise<ReadonlyMap<K, R>> | ReadonlyMap<K, R>;

export type QueueResult<R> =
  | { status: "applied"; result: R }
  | { status: "superseded" }
  | { status: "failed"; error: unknown };

type Waiter<R> = (result: QueueResult<R>) => void;

interface PendingEntry<V, R> {
  value: V;
  waiters: Waiter<R>[];
}

export class BatchQueue<K, V, R> {
  private pending = new Map<K, PendingEntry<V, R>>();
  private timer: NodeJS.Timeout | undefined;
  private activeFlush: Promise<void> | undefined;
  private flushRequestedWhileActive = false;
  private accepting = true;

  constructor(
    private readonly intervalMs: number,
    private readonly handler: BatchHandler<K, V, R>,
    private readonly reportError: (error: unknown) => void = console.error,
  ) {
    if (!Number.isSafeInteger(intervalMs) || intervalMs <= 0) {
      throw new TypeError("intervalMs must be a positive safe integer");
    }
  }

  start(): this {
    if (this.timer) return this;
    if (!this.accepting) {
      throw new Error("A drained BatchQueue cannot be restarted");
    }

    this.timer = setInterval(() => {
      void this.flush();
    }, this.intervalMs);
    this.timer.unref();

    return this;
  }

  enqueue(key: K, value: V): Promise<QueueResult<R>> {
    if (!this.accepting) {
      throw new Error("BatchQueue is shutting down");
    }

    const previous = this.pending.get(key);
    if (previous) {
      for (const resolve of previous.waiters) {
        resolve({ status: "superseded" });
      }

      // Reinsert so Map preserves the latest enqueue order.
      this.pending.delete(key);
    }

    return new Promise<QueueResult<R>>((resolve) => {
      this.pending.set(key, { value, waiters: [resolve] });
    });
  }

  get size(): number {
    return this.pending.size;
  }

  flush(): Promise<void> {
    if (this.activeFlush) {
      this.flushRequestedWhileActive ||= this.pending.size > 0;
      return this.activeFlush;
    }
    if (this.pending.size === 0) return Promise.resolve();

    const snapshot = this.pending;
    this.pending = new Map();

    const values = new Map<K, V>();
    for (const [key, entry] of snapshot) {
      values.set(key, entry.value);
    }

    this.activeFlush = (async () => {
      try {
        const results = await this.handler(values);

        for (const [key, entry] of snapshot) {
          if (!results.has(key)) {
            const error = new Error(
              `Batch handler did not return a result for key ${String(key)}`,
            );
            for (const resolve of entry.waiters) {
              resolve({ status: "failed", error });
            }
            continue;
          }

          const result = results.get(key) as R;
          for (const resolve of entry.waiters) {
            resolve({ status: "applied", result });
          }
        }
      } catch (error) {
        this.reportError(error);
        for (const entry of snapshot.values()) {
          for (const resolve of entry.waiters) {
            resolve({ status: "failed", error });
          }
        }
      }
    })().finally(() => {
      this.activeFlush = undefined;
      if (this.flushRequestedWhileActive && this.pending.size > 0) {
        this.flushRequestedWhileActive = false;
        queueMicrotask(() => void this.flush());
      }
    });

    return this.activeFlush;
  }

  stopTimer(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  async drain(): Promise<void> {
    this.accepting = false;
    this.stopTimer();

    while (this.activeFlush || this.pending.size > 0) {
      if (this.activeFlush) {
        await this.activeFlush;
      } else {
        await this.flush();
      }
    }
  }
}
