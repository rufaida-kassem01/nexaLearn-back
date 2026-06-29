import { Injectable } from '@nestjs/common';

interface WindowEntry {
  timestamps: number[];
}

/**
 * Sliding-window rate limiter for the transcript chat endpoint.
 *
 * NOTE: state is in-process. With multiple app instances behind a load balancer
 * the effective limit is `maxRequests × instances`, and it resets on restart.
 * For a strict cross-instance limit, back this with Redis (shared store + TTL).
 * The pruning below bounds memory so idle users don't accumulate forever.
 */
@Injectable()
export class ChatRateLimiterService {
  /** Max requests per sliding window per user. */
  private readonly maxRequests = 20;
  /** Window size in ms (1 hour). */
  private readonly windowMs = 60 * 60 * 1000;
  /** Sweep idle entries every N checks to keep the map bounded. */
  private readonly sweepEvery = 1000;

  private readonly store = new Map<string, WindowEntry>();
  private checksSinceSweep = 0;

  /** Returns true if the request is allowed. */
  check(userId: string): boolean {
    const now = Date.now();
    const cutoff = now - this.windowMs;

    this.maybeSweep(cutoff);

    let entry = this.store.get(userId);
    if (!entry) {
      entry = { timestamps: [] };
      this.store.set(userId, entry);
    }

    entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

    if (entry.timestamps.length >= this.maxRequests) {
      return false;
    }

    entry.timestamps.push(now);
    return true;
  }

  /**
   * Periodically drops entries whose timestamps have all aged out, so the map
   * doesn't grow unbounded with one-off users.
   */
  private maybeSweep(cutoff: number): void {
    if (++this.checksSinceSweep < this.sweepEvery) return;
    this.checksSinceSweep = 0;

    for (const [userId, entry] of this.store) {
      const fresh = entry.timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) {
        this.store.delete(userId);
      } else {
        entry.timestamps = fresh;
      }
    }
  }
}
