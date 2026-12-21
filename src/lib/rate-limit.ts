import type { KvNamespaceLike } from '../types/contracts';
import { isHttpsUrl } from './html-utils';

export const LEAD_RATE_LIMIT_MAX = 5;
export const LEAD_RATE_LIMIT_WINDOW_SECONDS = 600;
export const MAX_MEMORY_BUCKETS = 1000;
export const DEFAULT_ALLOWED_ORIGIN = 'https://levelupcleaning.ca';

const STATIC_ALLOWED_HTTPS_HOSTS = new Set([
  'levelupcleaning.ca',
  'www.levelupcleaning.ca',
  'levelup-v2-blond.vercel.app',
]);

const PAGES_DEV_HOST_REGEX =
  /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)?(?:levelup-cleaning-edmonton|levelup-cleaning|levelup)\.pages\.dev$/i;

const IPV4_REGEX =
  /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;

const IPV6_REGEX = /^[0-9a-fA-F:]{2,45}$/;

export interface OriginEnv {
  PUBLIC_SITE_ORIGIN?: string;
}

export interface RateLimitEnv {
  LEVELUP_KV?: KvNamespaceLike;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
}

export interface RateLimitOptions {
  fetchImpl?: typeof fetch;
  nowMs?: number;
  limit?: number;
  windowSeconds?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  limit: number;
  backend: 'kv' | 'upstash' | 'memory';
}

interface MemoryBucket {
  count: number;
  resetAt: number;
}

const memoryBuckets = new Map<string, MemoryBucket>();

export function resetInMemoryRateLimitStore(): void {
  memoryBuckets.clear();
}

export function getInMemoryRateLimitSize(): number {
  return memoryBuckets.size;
}

export function createFetchTimeoutSignal(timeoutMs = 8000): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(timeoutMs);
  }
  return undefined;
}

export type BoundedJsonResult =
  | { ok: true; data: unknown }
  | { ok: false; reason: 'too_large' | 'invalid_json' };

export async function readBoundedJson(
  request: Request,
  maxBytes: number,
): Promise<BoundedJsonResult> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return { ok: false, reason: 'too_large' };
    }
  }

  let rawText = '';
  const body = request.body;
  if (body && typeof body.getReader === 'function') {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        if (value !== undefined && value !== null) {
          const chunk =
            value instanceof Uint8Array ? value : new TextEncoder().encode(String(value));
          totalBytes += chunk.byteLength;
          if (totalBytes > maxBytes) {
            try {
              await reader.cancel();
            } catch {
              void 0;
            }
            return { ok: false, reason: 'too_large' };
          }
          rawText += decoder.decode(chunk, { stream: true });
        }
      }
      rawText += decoder.decode();
    } catch {
      return { ok: false, reason: 'invalid_json' };
    } finally {
      try {
        reader.releaseLock();
      } catch {
        void 0;
      }
    }
  } else {
    try {
      rawText = await request.text();
    } catch {
      return { ok: false, reason: 'invalid_json' };
    }
    if (new TextEncoder().encode(rawText).byteLength > maxBytes) {
      return { ok: false, reason: 'too_large' };
    }
  }

  try {
    return { ok: true, data: JSON.parse(rawText) };
  } catch {
    return { ok: false, reason: 'invalid_json' };
  }
}

function isValidIpAddress(candidate: string): boolean {
  if (IPV4_REGEX.test(candidate)) {
    return true;
  }
  return candidate.includes(':') && IPV6_REGEX.test(candidate);
}

export function extractClientIp(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP')?.trim();
  if (cfIp) {
    return cfIp;
  }
  const forwarded = request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim();
  if (forwarded && isValidIpAddress(forwarded)) {
    return forwarded;
  }
  return 'unknown';
}

export async function hashClientIp(ip: string): Promise<string> {
  const normalized = String(ip ?? '').trim().toLowerCase() || 'unknown';
  const encoded = new TextEncoder().encode(normalized);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function parseConfiguredOrigin(rawOrigin?: string): string | null {
  const trimmed = String(rawOrigin ?? '').trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

export function isAllowedLeadOrigin(
  originHeader: string | null | undefined,
  env?: OriginEnv,
): boolean {
  const trimmed = String(originHeader ?? '').trim();
  if (!trimmed) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.origin !== trimmed) {
    return false;
  }

  const configuredOrigin = parseConfiguredOrigin(env?.PUBLIC_SITE_ORIGIN);
  if (configuredOrigin && parsed.origin === configuredOrigin) {
    return true;
  }

  if (parsed.protocol === 'https:' && parsed.port === '') {
    const host = parsed.hostname.toLowerCase();
    if (STATIC_ALLOWED_HTTPS_HOSTS.has(host)) {
      return true;
    }
    if (PAGES_DEV_HOST_REGEX.test(host)) {
      return true;
    }
  }

  if (parsed.protocol === 'http:') {
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') {
      return true;
    }
  }

  return false;
}

export function resolveAllowedOrigin(
  candidateUrl: string | null | undefined,
  env?: OriginEnv,
): string {
  const trimmed = String(candidateUrl ?? '').trim();
  if (trimmed) {
    try {
      const parsed = new URL(trimmed);
      if (isAllowedLeadOrigin(parsed.origin, env)) {
        return parsed.origin;
      }
    } catch {
      void 0;
    }
  }
  return parseConfiguredOrigin(env?.PUBLIC_SITE_ORIGIN) ?? DEFAULT_ALLOWED_ORIGIN;
}

function parseKvBucket(raw: string | null): MemoryBucket | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<MemoryBucket>;
    if (
      typeof parsed.count === 'number' &&
      Number.isFinite(parsed.count) &&
      typeof parsed.resetAt === 'number' &&
      Number.isFinite(parsed.resetAt)
    ) {
      return { count: Math.max(0, Math.floor(parsed.count)), resetAt: parsed.resetAt };
    }
    return null;
  } catch {
    return null;
  }
}

function checkMemoryRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  nowMs: number,
): RateLimitResult {
  const existing = memoryBuckets.get(key);
  if (existing && nowMs < existing.resetAt) {
    if (existing.count >= limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000)),
        limit,
        backend: 'memory',
      };
    }
    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, limit - existing.count),
      retryAfterSeconds: 0,
      limit,
      backend: 'memory',
    };
  }

  if (memoryBuckets.size >= MAX_MEMORY_BUCKETS) {
    for (const [bucketKey, bucket] of memoryBuckets.entries()) {
      if (nowMs >= bucket.resetAt) {
        memoryBuckets.delete(bucketKey);
      }
    }
  }

  while (memoryBuckets.size >= MAX_MEMORY_BUCKETS) {
    const oldestKey = memoryBuckets.keys().next().value as string;
    memoryBuckets.delete(oldestKey);
  }

  memoryBuckets.set(key, {
    count: 1,
    resetAt: nowMs + windowSeconds * 1000,
  });

  return {
    allowed: true,
    remaining: Math.max(0, limit - 1),
    retryAfterSeconds: 0,
    limit,
    backend: 'memory',
  };
}

export async function checkLeadRateLimit(
  requestOrIp: Request | string,
  env?: RateLimitEnv,
  options?: RateLimitOptions,
): Promise<RateLimitResult> {
  const ip =
    typeof requestOrIp === 'string'
      ? requestOrIp.trim() || 'unknown'
      : extractClientIp(requestOrIp);
  const ipHash = await hashClientIp(ip);
  const key = `rl:lead:${ipHash}`;
  const limit = options?.limit ?? LEAD_RATE_LIMIT_MAX;
  const windowSeconds = options?.windowSeconds ?? LEAD_RATE_LIMIT_WINDOW_SECONDS;
  const nowMs = options?.nowMs ?? Date.now();
  const fetcher = options?.fetchImpl ?? globalThis.fetch;

  if (env?.LEVELUP_KV) {
    try {
      const existing = parseKvBucket(await env.LEVELUP_KV.get(key));
      if (existing && nowMs < existing.resetAt) {
        if (existing.count >= limit) {
          return {
            allowed: false,
            remaining: 0,
            retryAfterSeconds: windowSeconds,
            limit,
            backend: 'kv',
          };
        }
        const nextCount = existing.count + 1;
        const ttl = Math.max(60, Math.ceil((existing.resetAt - nowMs) / 1000));
        await env.LEVELUP_KV.put(
          key,
          JSON.stringify({ count: nextCount, resetAt: existing.resetAt }),
          { expirationTtl: ttl },
        );
        return {
          allowed: true,
          remaining: Math.max(0, limit - nextCount),
          retryAfterSeconds: 0,
          limit,
          backend: 'kv',
        };
      }

      await env.LEVELUP_KV.put(
        key,
        JSON.stringify({ count: 1, resetAt: nowMs + windowSeconds * 1000 }),
        { expirationTtl: windowSeconds },
      );
      return {
        allowed: true,
        remaining: Math.max(0, limit - 1),
        retryAfterSeconds: 0,
        limit,
        backend: 'kv',
      };
    } catch {
      void 0;
    }
  }

  if (env?.UPSTASH_REDIS_REST_URL?.trim() && env?.UPSTASH_REDIS_REST_TOKEN?.trim()) {
    const baseUrl = env.UPSTASH_REDIS_REST_URL.trim().replace(/\/+$/, '');
    if (isHttpsUrl(baseUrl)) {
      const token = env.UPSTASH_REDIS_REST_TOKEN.trim();
      const headers = {
        Authorization: `Bearer ${token}`,
      };
      try {
        const incrRes = await fetcher(`${baseUrl}/incr/${encodeURIComponent(key)}`, {
          method: 'POST',
          headers,
          signal: createFetchTimeoutSignal(),
        });
        if (incrRes.ok) {
          const parsed = (await incrRes.json()) as { result?: unknown };
          const count = Number(parsed.result);
          if (Number.isFinite(count) && count >= 1) {
            if (count === 1) {
              await fetcher(`${baseUrl}/expire/${encodeURIComponent(key)}/${windowSeconds}`, {
                method: 'POST',
                headers,
                signal: createFetchTimeoutSignal(),
              });
            }
            if (count > limit) {
              return {
                allowed: false,
                remaining: 0,
                retryAfterSeconds: windowSeconds,
                limit,
                backend: 'upstash',
              };
            }
            return {
              allowed: true,
              remaining: Math.max(0, limit - count),
              retryAfterSeconds: 0,
              limit,
              backend: 'upstash',
            };
          }
        }
      } catch {
        void 0;
      }
    }
  }

  return checkMemoryRateLimit(key, limit, windowSeconds, nowMs);
}
