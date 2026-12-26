import crypto from "crypto";

/**
 * Centralized sliding-window rate limiter keyed by hashed API key.
 * Default cap is 28 req/min (leaving headroom beneath the TMS 30 req/min limit)
 * and honors server-provided Retry-After cooldowns.
 */
interface BucketState {
  timestamps: number[];
  cooldownUntil: number;
  queue: Promise<void>;
}

const globalForLimiter = globalThis as unknown as {
  __tmsRateBuckets?: Map<string, BucketState>;
};

function getBuckets(): Map<string, BucketState> {
  if (!globalForLimiter.__tmsRateBuckets) {
    globalForLimiter.__tmsRateBuckets = new Map<string, BucketState>();
  }
  return globalForLimiter.__tmsRateBuckets;
}

function keyHash(apiKey: string): string {
  return crypto.createHash("sha256").update(apiKey).digest("hex").slice(0, 16);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class CentralizedRateLimiter {
  private readonly maxPerMinute: number;
  private readonly windowMs: number;
  private readonly nowFn: () => number;
  private readonly sleepFn: (ms: number) => Promise<void>;

  constructor(opts?: {
    maxPerMinute?: number;
    windowMs?: number;
    nowFn?: () => number;
    sleepFn?: (ms: number) => Promise<void>;
  }) {
    this.maxPerMinute =
      opts?.maxPerMinute ??
      Math.max(1, Number(process.env.TMS_RATE_LIMIT_PER_MINUTE || "28"));
    this.windowMs = opts?.windowMs ?? 60_000;
    this.nowFn = opts?.nowFn ?? (() => Date.now());
    this.sleepFn = opts?.sleepFn ?? sleep;
  }

  private getBucket(apiKey: string): BucketState {
    const id = keyHash(apiKey);
    const buckets = getBuckets();
    let bucket = buckets.get(id);
    if (!bucket) {
      bucket = { timestamps: [], cooldownUntil: 0, queue: Promise.resolve() };
      buckets.set(id, bucket);
    }
    return bucket;
  }

  /** Register a server Retry-After cooldown so concurrent callers also pause. */
  public applyCooldown(apiKey: string, durationMs: number): void {
    const bucket = this.getBucket(apiKey);
    const until = this.nowFn() + Math.max(0, durationMs);
    if (until > bucket.cooldownUntil) {
      bucket.cooldownUntil = until;
    }
  }

  /** Serialize slot acquisition per API key to strictly enforce the rate cap. */
  public async acquire(apiKey: string): Promise<void> {
    const bucket = this.getBucket(apiKey);
    let release!: () => void;
    const prev = bucket.queue;
    bucket.queue = new Promise<void>((res) => {
      release = res;
    });

    await prev;
    try {
      while (true) {
        const now = this.nowFn();
        if (bucket.cooldownUntil > now) {
          await this.sleepFn(bucket.cooldownUntil - now);
          continue;
        }
        bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < this.windowMs);
        if (bucket.timestamps.length < this.maxPerMinute) {
          bucket.timestamps.push(now);
          return;
        }
        const oldest = bucket.timestamps[0];
        const waitMs = Math.max(10, this.windowMs - (now - oldest) + 5);
        await this.sleepFn(waitMs);
      }
    } finally {
      release();
    }
  }

  public getRemaining(apiKey: string): number {
    const bucket = this.getBucket(apiKey);
    const now = this.nowFn();
    const recent = bucket.timestamps.filter((ts) => now - ts < this.windowMs);
    return Math.max(0, this.maxPerMinute - recent.length);
  }

  public reset(apiKey?: string): void {
    const buckets = getBuckets();
    if (apiKey) buckets.delete(keyHash(apiKey));
    else buckets.clear();
  }
}

export const sharedTmsRateLimiter = new CentralizedRateLimiter();
