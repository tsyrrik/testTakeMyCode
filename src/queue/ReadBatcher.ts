type ReadHandler<Q, R> = (
  queries: ReadonlyMap<string, Q>,
) => Promise<ReadonlyMap<string, R>> | ReadonlyMap<string, R>;

interface ReadWaiter<R> {
  resolve(value: R): void;
  reject(error: unknown): void;
}

interface ReadEntry<Q, R> {
  query: Q;
  waiters: ReadWaiter<R>[];
}

export class ReadBatcher<Q, R> {
  private pending = new Map<string, ReadEntry<Q, R>>();
  private inFlight = new Map<string, ReadEntry<Q, R>>();
  private timer: NodeJS.Timeout | undefined;
  private activeFlush: Promise<void> | undefined;
  private accepting = true;
  private flushRequestedWhileActive = false;

  constructor(
    private readonly intervalMs: number,
    private readonly handler: ReadHandler<Q, R>,
  ) {}

  start(): this {
    if (this.timer) return this;
    this.timer = setInterval(() => void this.flush(), this.intervalMs);
    this.timer.unref();
    return this;
  }

  enqueue(key: string, query: Q): Promise<R> {
    if (!this.accepting) throw new Error("ReadBatcher is shutting down");

    const existing = this.pending.get(key) ?? this.inFlight.get(key);
    return new Promise<R>((resolve, reject) => {
      if (existing) {
        existing.waiters.push({ resolve, reject });
        return;
      }
      this.pending.set(key, { query, waiters: [{ resolve, reject }] });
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
    this.inFlight = snapshot;

    const queries = new Map<string, Q>();
    for (const [key, entry] of snapshot) queries.set(key, entry.query);

    this.activeFlush = (async () => {
      try {
        const results = await this.handler(queries);
        for (const [key, entry] of snapshot) {
          if (!results.has(key)) {
            const error = new Error(`Missing read result for key ${key}`);
            for (const waiter of entry.waiters) waiter.reject(error);
            continue;
          }
          const result = results.get(key) as R;
          for (const waiter of entry.waiters) waiter.resolve(result);
        }
      } catch (error) {
        for (const entry of snapshot.values()) {
          for (const waiter of entry.waiters) waiter.reject(error);
        }
      }
    })().finally(() => {
      this.inFlight = new Map();
      this.activeFlush = undefined;
      if (this.flushRequestedWhileActive && this.pending.size > 0) {
        this.flushRequestedWhileActive = false;
        queueMicrotask(() => void this.flush());
      }
    });

    return this.activeFlush;
  }

  async drain(): Promise<void> {
    this.accepting = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;

    while (this.activeFlush || this.pending.size > 0) {
      if (this.activeFlush) await this.activeFlush;
      else await this.flush();
    }
  }
}
