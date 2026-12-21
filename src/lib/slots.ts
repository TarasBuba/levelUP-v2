import type { KvNamespaceLike, KvPutOptions } from '../types/contracts';
import { isHttpsUrl } from './html-utils';
import { createFetchTimeoutSignal } from './rate-limit';

export type { KvNamespaceLike, KvPutOptions };

export const DEFAULT_WEEKLY_SLOTS = 3;
export const WEEKLY_SLOTS_KV_KEY = 'weekly_open_slots';

export interface SlotsStorageEnv {
  LEVELUP_KV?: KvNamespaceLike;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
}

export interface SlotsPersistResult {
  persisted: boolean;
  backend: 'kv' | 'upstash' | 'none';
}

export interface SlotsStatus {
  slots: number;
  label: string;
  urgent: boolean;
}

export function parseSlotsValue(raw: unknown): number {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      return DEFAULT_WEEKLY_SLOTS;
    }
    return Math.min(9, Math.max(0, Math.round(raw)));
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      return DEFAULT_WEEKLY_SLOTS;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      return DEFAULT_WEEKLY_SLOTS;
    }
    return Math.min(9, Math.max(0, Math.round(parsed)));
  }

  return DEFAULT_WEEKLY_SLOTS;
}

export function getSlotsStatus(raw: unknown): SlotsStatus {
  const slots = parseSlotsValue(raw);

  if (slots === 0) {
    return {
      slots: 0,
      label: 'Fully booked this week — now booking next week in Edmonton',
      urgent: true,
    };
  }

  if (slots === 1) {
    return {
      slots: 1,
      label: 'Only 1 open slot left in Edmonton this week',
      urgent: true,
    };
  }

  if (slots <= 3) {
    return {
      slots,
      label: `${slots} open slots left in Edmonton this week`,
      urgent: true,
    };
  }

  return {
    slots,
    label: `${slots} open slots available in Edmonton this week`,
    urgent: false,
  };
}

export async function readWeeklySlotsRaw(
  env?: SlotsStorageEnv,
  fetchImpl?: typeof fetch,
): Promise<unknown> {
  if (env?.LEVELUP_KV) {
    try {
      const value = await env.LEVELUP_KV.get(WEEKLY_SLOTS_KV_KEY);
      if (value !== null && value !== undefined) {
        return value;
      }
    } catch {
      void 0;
    }
  }

  if (env?.UPSTASH_REDIS_REST_URL?.trim() && env?.UPSTASH_REDIS_REST_TOKEN?.trim()) {
    const baseUrl = env.UPSTASH_REDIS_REST_URL.trim().replace(/\/+$/, '');
    if (isHttpsUrl(baseUrl)) {
      const token = env.UPSTASH_REDIS_REST_TOKEN.trim();
      const fetcher = fetchImpl ?? globalThis.fetch;
      try {
        const res = await fetcher(`${baseUrl}/get/${WEEKLY_SLOTS_KV_KEY}`, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
          },
          signal: createFetchTimeoutSignal(),
        });
        if (res.ok) {
          const json = (await res.json()) as { result?: unknown };
          if (json.result !== null && json.result !== undefined) {
            return json.result;
          }
        }
      } catch {
        void 0;
      }
    }
  }

  return undefined;
}

export async function readWeeklySlots(
  env?: SlotsStorageEnv,
  fetchImpl?: typeof fetch,
): Promise<SlotsStatus> {
  const raw = await readWeeklySlotsRaw(env, fetchImpl);
  return getSlotsStatus(raw);
}

export async function writeWeeklySlots(
  slots: number,
  env?: SlotsStorageEnv,
  fetchImpl?: typeof fetch,
): Promise<SlotsPersistResult> {
  const clamped = parseSlotsValue(slots);

  if (env?.LEVELUP_KV) {
    try {
      await env.LEVELUP_KV.put(WEEKLY_SLOTS_KV_KEY, String(clamped));
      return { persisted: true, backend: 'kv' };
    } catch {
      void 0;
    }
  }

  if (env?.UPSTASH_REDIS_REST_URL?.trim() && env?.UPSTASH_REDIS_REST_TOKEN?.trim()) {
    const baseUrl = env.UPSTASH_REDIS_REST_URL.trim().replace(/\/+$/, '');
    if (isHttpsUrl(baseUrl)) {
      const token = env.UPSTASH_REDIS_REST_TOKEN.trim();
      const fetcher = fetchImpl ?? globalThis.fetch;
      try {
        const res = await fetcher(`${baseUrl}/set/${WEEKLY_SLOTS_KV_KEY}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: String(clamped),
          signal: createFetchTimeoutSignal(),
        });
        if (res.ok) {
          return { persisted: true, backend: 'upstash' };
        }
      } catch {
        void 0;
      }
    }
  }

  return { persisted: false, backend: 'none' };
}
