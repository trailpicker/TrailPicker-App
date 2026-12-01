/** Bounded, single-flight cache with independently cancellable subscribers. */
type Entry<T> = { value: T; at: number; stale: boolean };
type Pending = { promise: Promise<Entry<unknown>>; controller: AbortController; subscribers: number };
export function abortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
    if (signal.aborted) abort();
  });
}
export class WeatherCache {
  private values = new Map<string, { value: unknown; at: number }>();
  private pending = new Map<string, Pending>();
  constructor(private limit = 256, private clock = Date.now) {}
  async get<T>(key: string, ttl: number, staleFor: number,
    load: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal,
    onAccess?: (kind: "hit" | "join" | "miss") => void): Promise<Entry<T>> {
    signal?.throwIfAborted();
    const old = this.values.get(key), now = this.clock();
    if (old && now - old.at < ttl) {
      this.values.delete(key); this.values.set(key, old);
      onAccess?.("hit");
      return { ...old, value: old.value as T, stale: false };
    }
    let work = this.pending.get(key);
    if (!work) {
      if (this.pending.size >= 64) throw Error("Weather service busy. Try again shortly.");
      onAccess?.("miss");
      const controller = new AbortController();
      // Defer load to ensure the pending entry exists even for synchronous failures.
      const pending: Pending = { controller, subscribers: 0, promise: Promise.resolve().then(async () => {
        try {
          const value = await load(controller.signal), at = this.clock();
          controller.signal.throwIfAborted();
          this.values.delete(key); this.values.set(key, { value, at });
          while (this.values.size > this.limit) this.values.delete(this.values.keys().next().value!);
          return { value, at, stale: false };
        } catch (e) {
          if (!controller.signal.aborted && old && this.clock() - old.at < ttl + staleFor)
            return { value: old.value, at: old.at, stale: true };
          throw e;
        } finally {
          if (this.pending.get(key) === pending) this.pending.delete(key);
        }
      }) };
      this.pending.set(key, pending); work = pending;
    } else onAccess?.("join");
    work.subscribers++;
    try { return await abortable(work.promise as Promise<Entry<T>>, signal); }
    finally {
      if (--work.subscribers === 0 && this.pending.get(key) === work) {
        this.pending.delete(key); work.controller.abort();
      }
    }
  }
}
let running = 0, backgroundRunning = 0;
type Waiting = { start: () => void; priority: number };
const queue: Waiting[] = [];
function drain() {
  while (running < 6) {
    let index = -1;
    for (let i = 0; i < queue.length; i++) {
      if (queue[i].priority >= 2 && backgroundRunning >= 4) continue;
      if (index < 0 || queue[i].priority < queue[index].priority) index = i;
    }
    if (index < 0) return;
    const [next] = queue.splice(index, 1);
    running++;
    if (next.priority >= 2) backgroundRunning++;
    next.start();
  }
}
/** Six global slots; reserve two for interactive work when refining ranges. */
export async function limited<T>(work: () => Promise<T>, signal?: AbortSignal, priority = 1): Promise<T> {
  signal?.throwIfAborted();
  if (queue.length >= 64) throw Error("Weather service busy.");
  await new Promise<void>((resolve, reject) => {
    const abort = () => {
      const index = queue.indexOf(entry);
      if (index >= 0) { queue.splice(index, 1); reject(signal?.reason); drain(); }
    };
    const entry = { priority, start: () => { signal?.removeEventListener("abort", abort); resolve(); } };
    queue.push(entry);
    signal?.addEventListener("abort", abort, { once: true });
    drain();
  });
  try { signal?.throwIfAborted(); return await work(); }
  finally {
    running--;
    if (priority >= 2) backgroundRunning--;
    drain();
  }
}
/** Bound per-forecast outstanding work without waiting for the slowest in a batch. */
export async function mapWeather<T, R>(items: readonly T[], width: number,
  work: (item: T) => Promise<R>, signal?: AbortSignal): Promise<R[]> {
  let cursor = 0;
  const output: R[] = [];
  await Promise.all(Array.from({ length: Math.min(width, items.length) }, async () => {
    while (!signal?.aborted && cursor < items.length) {
      const index = cursor++;
      output[index] = await work(items[index]);
    }
  }));
  return output.filter(() => true); // omit holes left by cancellation
}
