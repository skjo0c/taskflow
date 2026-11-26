import { Redis } from 'ioredis';
import type { CacheProvider, CacheStats, RateLimitResult } from './types.ts';

class RedisCacheProvider implements CacheProvider {
  public readonly mode = 'redis' as const;
  private client: Redis;
  private hits = 0;
  private misses = 0;
  private invalidations = 0;
  private rateLimitBlocks = 0;

  constructor(redisUrl: string) {
    this.client = new Redis(redisUrl, {
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
    });

    this.client.on('error', (err) => {
      console.error('Redis client error:', err.message);
    });
  }

  async getJson<T>(key: string): Promise<T | null> {
    try {
      const raw = await this.client.get(key);
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch (err) {
      console.error('Redis getJson error:', err);
      return null;
    }
  }

  async setJson<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    try {
      await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch (err) {
      console.error('Redis setJson error:', err);
    }
  }

  async getUserCacheVersion(userId: string): Promise<number> {
    try {
      const val = await this.client.get(`tasks:ver:${userId}`);
      if (!val) {
        await this.client.set(`tasks:ver:${userId}`, '1');
        return 1;
      }
      return Number(val) || 1;
    } catch {
      return 1;
    }
  }

  async bumpUserCacheVersion(userId: string): Promise<number> {
    this.invalidations += 1;
    try {
      return await this.client.incr(`tasks:ver:${userId}`);
    } catch {
      return Date.now();
    }
  }

  async checkRateLimit(bucketKey: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    const nowSec = Math.floor(Date.now() / 1000);
    const windowId = Math.floor(nowSec / windowSeconds);
    const key = `rl:${bucketKey}:${windowId}`;
    const resetEpochSec = (windowId + 1) * windowSeconds;

    try {
      const count = await this.client.incr(key);
      if (count === 1) {
        await this.client.expire(key, windowSeconds + 1);
      }
      return {
        allowed: count <= limit,
        limit,
        remaining: Math.max(0, limit - count),
        resetEpochSec,
      };
    } catch {
      return {
        allowed: true,
        limit,
        remaining: limit,
        resetEpochSec,
      };
    }
  }

  recordHit(): void {
    this.hits += 1;
  }

  recordMiss(): void {
    this.misses += 1;
  }

  recordRateLimitBlock(): void {
    this.rateLimitBlocks += 1;
  }

  getStats(): CacheStats {
    return {
      mode: this.mode,
      hits: this.hits,
      misses: this.misses,
      invalidations: this.invalidations,
      rateLimitBlocks: this.rateLimitBlocks,
    };
  }
}

class InMemoryCacheProvider implements CacheProvider {
  public readonly mode = 'memory' as const;
  private store = new Map<string, { value: string; expiresAt: number }>();
  private versions = new Map<string, number>();
  private rateLimits = new Map<string, { count: number; expiresAt: number }>();
  private hits = 0;
  private misses = 0;
  private invalidations = 0;
  private rateLimitBlocks = 0;

  async getJson<T>(key: string): Promise<T | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return JSON.parse(entry.value) as T;
  }

  async setJson<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    // Cap in-memory cache size to prevent unbounded growth during browser benchmarks
    if (this.store.size > 2000) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) this.store.delete(oldestKey);
    }
    this.store.set(key, {
      value: JSON.stringify(value),
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  async getUserCacheVersion(userId: string): Promise<number> {
    const current = this.versions.get(userId);
    if (!current) {
      this.versions.set(userId, 1);
      return 1;
    }
    return current;
  }

  async bumpUserCacheVersion(userId: string): Promise<number> {
    this.invalidations += 1;
    const next = (this.versions.get(userId) ?? 1) + 1;
    this.versions.set(userId, next);
    return next;
  }

  async checkRateLimit(bucketKey: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    const nowSec = Math.floor(Date.now() / 1000);
    const windowId = Math.floor(nowSec / windowSeconds);
    const key = `rl:${bucketKey}:${windowId}`;
    const resetEpochSec = (windowId + 1) * windowSeconds;

    const existing = this.rateLimits.get(key);
    let count = 1;
    if (existing && existing.expiresAt > Date.now()) {
      count = existing.count + 1;
      existing.count = count;
    } else {
      if (this.rateLimits.size > 2000) {
        this.rateLimits.clear();
      }
      this.rateLimits.set(key, {
        count: 1,
        expiresAt: resetEpochSec * 1000,
      });
    }

    return {
      allowed: count <= limit,
      limit,
      remaining: Math.max(0, limit - count),
      resetEpochSec,
    };
  }

  recordHit(): void {
    this.hits += 1;
  }

  recordMiss(): void {
    this.misses += 1;
  }

  recordRateLimitBlock(): void {
    this.rateLimitBlocks += 1;
  }

  getStats(): CacheStats {
    return {
      mode: this.mode,
      hits: this.hits,
      misses: this.misses,
      invalidations: this.invalidations,
      rateLimitBlocks: this.rateLimitBlocks,
    };
  }
}

export function createCacheProvider(): CacheProvider {
  const redisUrl = process.env.REDIS_URL?.trim();
  if (redisUrl) {
    return new RedisCacheProvider(redisUrl);
  }
  return new InMemoryCacheProvider();
}
