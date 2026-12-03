// Lightweight in-memory sliding-window rate limiter and concurrency gate for API routes.
export interface RateLimitDecision {
  allowed: boolean;
  retryAfter: number;
}

export class SlidingWindowLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly max: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;
  private readonly now: () => number;

  constructor(opts: { max: number; windowMs: number; maxKeys?: number; now?: () => number }) {
    this.max = opts.max;
    this.windowMs = opts.windowMs;
    this.maxKeys = opts.maxKeys ?? 5000;
    this.now = opts.now ?? Date.now;
  }

  take(key: string): RateLimitDecision {
    const now = this.now();
    const cutoff = now - this.windowMs;
    const recent = (this.buckets.get(key) ?? []).filter((t) => t > cutoff);
    if (recent.length >= this.max) {
      this.buckets.set(key, recent);
      const retryAfter = Math.max(1, Math.ceil((recent[0]! + this.windowMs - now) / 1000));
      return { allowed: false, retryAfter };
    }
    if (!this.buckets.has(key) && this.buckets.size >= this.maxKeys) this.prune(cutoff);
    recent.push(now);
    this.buckets.set(key, recent);
    return { allowed: true, retryAfter: 0 };
  }

  private prune(cutoff: number): void {
    for (const [k, list] of this.buckets) {
      if (list.every((t) => t <= cutoff)) this.buckets.delete(k);
    }
    if (this.buckets.size < this.maxKeys) return;
    // Prefer evicting non-saturated keys so active rate-limit locks cannot be flushed by key churn.
    for (const [k, list] of this.buckets) {
      if (list.length < this.max) {
        this.buckets.delete(k);
        if (this.buckets.size < this.maxKeys) return;
      }
    }
    const oldest = this.buckets.keys().next().value;
    if (oldest !== undefined) this.buckets.delete(oldest);
  }
}

export class ConcurrencyBusyError extends Error {
  readonly retryAfter: number;
  constructor(retryAfter = 5) {
    super("concurrency limit reached");
    this.retryAfter = retryAfter;
  }
}

export function createConcurrencyGate(maxConcurrent: number, retryAfter = 5) {
  let active = 0;
  return async function run<T>(fn: () => Promise<T>): Promise<T> {
    if (active >= maxConcurrent) throw new ConcurrencyBusyError(retryAfter);
    active += 1;
    try {
      return await fn();
    } finally {
      active -= 1;
    }
  };
}
