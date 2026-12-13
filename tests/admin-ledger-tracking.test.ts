import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  dispatchGoogleSheetsLead,
  dispatchWebhookFormProvider,
  LEAD_INDEX_MAX_ENTRIES,
  LEAD_KV_INDEX_KEY,
  LEAD_RETENTION_SECONDS,
  saveLeadRecord,
  sendAdminNotificationEmail,
  sendCustomerConfirmationEmail,
  type LeadLedgerRecord,
} from '../src/lib/lead-ledger';
import { calculateQuote } from '../src/lib/pricing';
import {
  checkLeadRateLimit,
  createFetchTimeoutSignal,
  extractClientIp,
  getInMemoryRateLimitSize,
  hashClientIp,
  isAllowedLeadOrigin,
  MAX_MEMORY_BUCKETS,
  resetInMemoryRateLimitStore,
  resolveAllowedOrigin,
} from '../src/lib/rate-limit';
import {
  initAdTracking,
  trackClientLeadConversion,
  trackClientViewContent,
} from '../src/lib/tracking';
import type { LeadSubmissionPayload } from '../src/types/contracts';

describe('rate-limit.ts — Origin allowlisting, IP hashing, timeouts, and KV/Upstash/memory rate limiting', () => {
  afterEach(() => {
    resetInMemoryRateLimitStore();
    vi.restoreAllMocks();
  });

  it('validates allowed origins and rejects spoofed or malformed origins', () => {
    expect(isAllowedLeadOrigin('https://levelupcleaning.ca')).toBe(true);
    expect(isAllowedLeadOrigin('https://www.levelupcleaning.ca')).toBe(true);
    expect(isAllowedLeadOrigin('https://levelup-v2-blond.vercel.app')).toBe(true);
    expect(isAllowedLeadOrigin('https://preview-abc.levelup-cleaning.pages.dev')).toBe(true);
    expect(isAllowedLeadOrigin('http://localhost:4321')).toBe(true);
    expect(isAllowedLeadOrigin('http://127.0.0.1:8788')).toBe(true);
    expect(
      isAllowedLeadOrigin('https://staging.example.ca', {
        PUBLIC_SITE_ORIGIN: 'https://staging.example.ca/',
      }),
    ).toBe(true);

    expect(isAllowedLeadOrigin('')).toBe(false);
    expect(isAllowedLeadOrigin(null)).toBe(false);
    expect(isAllowedLeadOrigin('not-a-url')).toBe(false);
    expect(isAllowedLeadOrigin('https://levelupcleaning.ca/evil')).toBe(false);
    expect(isAllowedLeadOrigin('http://levelupcleaning.ca')).toBe(false);
    expect(isAllowedLeadOrigin('https://evil.example')).toBe(false);
    expect(isAllowedLeadOrigin('https://levelupcleaning.ca.evil.com')).toBe(false);
    expect(isAllowedLeadOrigin('https://pages.dev')).toBe(false);
    expect(isAllowedLeadOrigin('https://evilpages.dev')).toBe(false);
    expect(isAllowedLeadOrigin('https://levelupcleaning.ca:8443')).toBe(false);
    expect(
      isAllowedLeadOrigin('https://staging.example.ca', {
        PUBLIC_SITE_ORIGIN: 'ftp://staging.example.ca',
      }),
    ).toBe(false);
    expect(
      isAllowedLeadOrigin('https://staging.example.ca', {
        PUBLIC_SITE_ORIGIN: 'not a valid origin',
      }),
    ).toBe(false);

    expect(resolveAllowedOrigin('https://preview.levelup.pages.dev/lp/move-out')).toBe(
      'https://preview.levelup.pages.dev',
    );
    expect(resolveAllowedOrigin('https://evil.example/phish')).toBe('https://levelupcleaning.ca');
    expect(
      resolveAllowedOrigin('https://evil.example/phish', {
        PUBLIC_SITE_ORIGIN: 'https://custom.levelupcleaning.ca',
      }),
    ).toBe('https://custom.levelupcleaning.ca');
    expect(resolveAllowedOrigin('invalid-url')).toBe('https://levelupcleaning.ca');
    expect(resolveAllowedOrigin(null)).toBe('https://levelupcleaning.ca');
  });

  it('extracts client IPs, hashes via SHA-256, and creates timeout signals with fallback', async () => {
    const cfReq = new Request('https://levelupcleaning.ca/api/lead', {
      headers: { 'CF-Connecting-IP': '198.51.100.7', 'X-Forwarded-For': '203.0.113.9' },
    });
    expect(extractClientIp(cfReq)).toBe('198.51.100.7');

    const xffReq = new Request('https://levelupcleaning.ca/api/lead', {
      headers: { 'X-Forwarded-For': '203.0.113.9, 10.0.0.1' },
    });
    expect(extractClientIp(xffReq)).toBe('203.0.113.9');

    const noIpReq = new Request('https://levelupcleaning.ca/api/lead');
    expect(extractClientIp(noIpReq)).toBe('unknown');

    const hashA = await hashClientIp('198.51.100.7');
    const hashB = await hashClientIp('  198.51.100.7 ');
    const hashEmpty = await hashClientIp('');
    expect(hashA).toMatch(/^[0-9a-f]{64}$/);
    expect(hashA).toBe(hashB);
    expect(hashEmpty).toBe(await hashClientIp('unknown'));

    const signal = createFetchTimeoutSignal(5000);
    expect(signal).toBeDefined();

    const originalTimeout = AbortSignal.timeout;
    Object.defineProperty(AbortSignal, 'timeout', {
      value: undefined,
      configurable: true,
      writable: true,
    });
    try {
      expect(createFetchTimeoutSignal(5000)).toBeUndefined();
    } finally {
      Object.defineProperty(AbortSignal, 'timeout', {
        value: originalTimeout,
        configurable: true,
        writable: true,
      });
    }
  });

  it('enforces 5 per 600s rate limits across Cloudflare KV, Upstash Redis, and capped memory fallback', async () => {
    const kvStore = new Map<string, string>();
    const kvPuts: Array<{ key: string; value: string; ttl?: number }> = [];
    const kv = {
      get: vi.fn(async (key: string) => kvStore.get(key) ?? null),
      put: vi.fn(async (key: string, value: string, opts?: { expirationTtl?: number }) => {
        kvStore.set(key, value);
        kvPuts.push({ key, value, ttl: opts?.expirationTtl });
      }),
    };

    const startMs = 1_800_000_000_000;
    for (let i = 1; i <= 5; i += 1) {
      const res = await checkLeadRateLimit('198.51.100.20', { LEVELUP_KV: kv }, { nowMs: startMs + i * 1000 });
      expect(res.allowed).toBe(true);
      expect(res.backend).toBe('kv');
      expect(res.remaining).toBe(5 - i);
    }
    expect(kvPuts[0].key).toMatch(/^rl:lead:[0-9a-f]{64}$/);
    expect(kvPuts[0].ttl).toBe(600);

    const blockedKv = await checkLeadRateLimit('198.51.100.20', { LEVELUP_KV: kv }, { nowMs: startMs + 10_000 });
    expect(blockedKv).toMatchObject({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 600,
      backend: 'kv',
    });

    const resetKv = await checkLeadRateLimit(
      '198.51.100.20',
      { LEVELUP_KV: kv },
      { nowMs: startMs + 601_000 },
    );
    expect(resetKv.allowed).toBe(true);
    expect(resetKv.remaining).toBe(4);

    kvStore.set(kvPuts[0].key, '{corrupt-json');
    const badJsonKv = await checkLeadRateLimit('198.51.100.20', { LEVELUP_KV: kv }, { nowMs: startMs + 602_000 });
    expect(badJsonKv.allowed).toBe(true);

    kvStore.set(kvPuts[0].key, JSON.stringify({ count: 'nope' }));
    const invalidShapeKv = await checkLeadRateLimit('198.51.100.20', { LEVELUP_KV: kv }, { nowMs: startMs + 603_000 });
    expect(invalidShapeKv.allowed).toBe(true);

    let redisCount = 0;
    const redisUrls: string[] = [];
    const upstashFetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      redisUrls.push(u);
      if (u.includes('/incr/')) {
        redisCount += 1;
        return new Response(JSON.stringify({ result: redisCount }), { status: 200 });
      }
      return new Response(JSON.stringify({ result: 1 }), { status: 200 });
    });

    const upstashEnv = {
      LEVELUP_KV: {
        get: vi.fn(async () => {
          throw new Error('KV hiccup');
        }),
        put: vi.fn(async () => {}),
      },
      UPSTASH_REDIS_REST_URL: 'https://redis.example/',
      UPSTASH_REDIS_REST_TOKEN: 'tok',
    };

    const up1 = await checkLeadRateLimit('198.51.100.30', upstashEnv, {
      fetchImpl: upstashFetch as unknown as typeof fetch,
    });
    expect(up1).toMatchObject({ allowed: true, remaining: 4, backend: 'upstash' });
    expect(redisUrls.some((u) => u.includes('/expire/') && u.endsWith('/600'))).toBe(true);

    redisCount = 5;
    const upBlocked = await checkLeadRateLimit('198.51.100.30', upstashEnv, {
      fetchImpl: upstashFetch as unknown as typeof fetch,
    });
    expect(upBlocked).toMatchObject({ allowed: false, retryAfterSeconds: 600, backend: 'upstash' });

    const failingUpstash = vi.fn(async () => {
      throw new Error('Redis down');
    });
    const memFallback = await checkLeadRateLimit(
      '   ',
      { UPSTASH_REDIS_REST_URL: 'https://redis.example', UPSTASH_REDIS_REST_TOKEN: 'tok' },
      { fetchImpl: failingUpstash as unknown as typeof fetch, nowMs: startMs },
    );
    expect(memFallback).toMatchObject({ allowed: true, remaining: 4, backend: 'memory' });

    resetInMemoryRateLimitStore();
    for (let i = 0; i < MAX_MEMORY_BUCKETS; i += 1) {
      await checkLeadRateLimit(`10.0.${Math.floor(i / 256)}.${i % 256}`, undefined, {
        nowMs: i < 5 ? startMs - 700_000 : startMs,
      });
    }
    expect(getInMemoryRateLimitSize()).toBe(MAX_MEMORY_BUCKETS);

    await checkLeadRateLimit('198.51.100.250', undefined, { nowMs: startMs + 100 });
    expect(getInMemoryRateLimitSize()).toBeLessThanOrEqual(MAX_MEMORY_BUCKETS);

    for (let i = 0; i < 10; i += 1) {
      await checkLeadRateLimit(`172.16.0.${i}`, undefined, { nowMs: startMs + 200 });
    }
    expect(getInMemoryRateLimitSize()).toBeLessThanOrEqual(MAX_MEMORY_BUCKETS);
  });
});

describe('lead-ledger.ts — Cloudflare KV + D1 90-day retention, Upstash fallback, Sheets, Resend, and Web3Forms', () => {
  const sampleRecord: LeadLedgerRecord = {
    leadId: 'LU-LEDGER1',
    createdAt: '2026-12-13T18:00:00.000Z',
    leadType: 'residential_quote',
    name: 'Jordan <Taylor>',
    phone: '(780) 710-1503',
    email: 'jordan@example.ca',
    postalCode: 'T6W',
    areaName: 'Windermere',
    service: 'move_out',
    serviceTitle: 'Move-Out / Move-In Inspection Clean',
    finalPreTaxCad: 285,
    estimatedGstCad: 14.25,
    preferredDate: 'Friday morning',
    snapPhotosCount: 0,
  };

  it('persists leads to Cloudflare KV with 90-day TTL and 500-ID capped index, plus optional D1 and Upstash fallback', async () => {
    expect(await saveLeadRecord(sampleRecord)).toBe(false);

    const existingIds = Array.from({ length: 505 }, (_, i) => `LU-OLD-${i}`);
    const kvData = new Map<string, string>([[LEAD_KV_INDEX_KEY, JSON.stringify(existingIds)]]);
    const kvCalls: Array<{ key: string; value: string; ttl?: number }> = [];
    const kvMock = {
      get: vi.fn(async (key: string) => kvData.get(key) ?? null),
      put: vi.fn(async (key: string, value: string, opts?: { expirationTtl?: number }) => {
        kvData.set(key, value);
        kvCalls.push({ key, value, ttl: opts?.expirationTtl });
      }),
    };

    const d1Bindings: unknown[][] = [];
    const d1Queries: string[] = [];
    const d1Mock = {
      prepare: vi.fn((query: string) => {
        d1Queries.push(query);
        return {
          bind: (...values: unknown[]) => {
            d1Bindings.push(values);
            return {
              run: vi.fn(async () => ({ success: true })),
            };
          },
        };
      }),
    };

    expect(
      await saveLeadRecord(sampleRecord, { LEVELUP_KV: kvMock, LEVELUP_DB: d1Mock }),
    ).toBe(true);

    expect(kvCalls).toHaveLength(2);
    expect(kvCalls[0].key).toBe('levelup_lead:LU-LEDGER1');
    expect(kvCalls[0].ttl).toBe(LEAD_RETENTION_SECONDS);
    expect(kvCalls[1].key).toBe(LEAD_KV_INDEX_KEY);
    expect(kvCalls[1].ttl).toBe(LEAD_RETENTION_SECONDS);
    const updatedIndex = JSON.parse(kvCalls[1].value) as string[];
    expect(updatedIndex).toHaveLength(LEAD_INDEX_MAX_ENTRIES);
    expect(updatedIndex[0]).toBe('LU-LEDGER1');

    expect(d1Queries[0]).toContain('INSERT OR REPLACE INTO leads');
    expect(d1Bindings[0][0]).toBe('LU-LEDGER1');
    expect(d1Bindings[0][5]).toBe('jordan@example.ca');
    expect(d1Bindings[0][11]).toBe('2027-03-13T18:00:00.000Z');

    kvData.set(LEAD_KV_INDEX_KEY, '{bad-json');
    expect(await saveLeadRecord({ ...sampleRecord, email: undefined, createdAt: 'not-a-date' }, { LEVELUP_KV: kvMock, LEVELUP_DB: d1Mock })).toBe(true);
    expect(d1Bindings[1][5]).toBeNull();

    kvData.set(LEAD_KV_INDEX_KEY, JSON.stringify({ not: 'an-array' }));
    expect(await saveLeadRecord(sampleRecord, { LEVELUP_KV: kvMock })).toBe(true);

    const failingKv = {
      get: vi.fn(async () => null),
      put: vi.fn(async () => {
        throw new Error('kv fail');
      }),
    };
    const failingD1 = {
      prepare: vi.fn(() => {
        throw new Error('d1 fail');
      }),
    };

    const upstashUrls: string[] = [];
    const upstashOk = vi.fn(async (url: string | URL | Request) => {
      upstashUrls.push(String(url));
      return new Response('{"result":"OK"}', { status: 200 });
    });

    expect(
      await saveLeadRecord(
        sampleRecord,
        {
          LEVELUP_KV: failingKv,
          LEVELUP_DB: failingD1,
          UPSTASH_REDIS_REST_URL: 'https://redis.example/',
          UPSTASH_REDIS_REST_TOKEN: 'tok',
        },
        upstashOk as unknown as typeof fetch,
      ),
    ).toBe(true);
    expect(upstashUrls).toEqual([
      `https://redis.example/set/levelup_lead:LU-LEDGER1?EX=${LEAD_RETENTION_SECONDS}`,
      'https://redis.example/lpush/levelup_leads_v1',
      'https://redis.example/ltrim/levelup_leads_v1/0/499',
    ]);
    expect(upstashUrls.some((u) => u.includes('vercel-storage.com'))).toBe(false);

    const upstashThrow = vi.fn(async () => {
      throw new Error('redis err');
    });
    expect(
      await saveLeadRecord(
        sampleRecord,
        { UPSTASH_REDIS_REST_URL: 'https://redis.example', UPSTASH_REDIS_REST_TOKEN: 'tok' },
        upstashThrow as unknown as typeof fetch,
      ),
    ).toBe(false);

    expect(await saveLeadRecord(sampleRecord, { LEVELUP_KV: failingKv })).toBe(false);
  });

  it('dispatches Google Sheets webhook and handles missing URL, HTTP error, and network failure', async () => {
    expect(await dispatchGoogleSheetsLead(sampleRecord)).toBe(false);

    const okFetch = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
    expect(
      await dispatchGoogleSheetsLead(
        sampleRecord,
        { GOOGLE_SHEETS_WEBHOOK_URL: 'https://script.google.com/macros/s/demo/exec' },
        okFetch as unknown as typeof fetch,
      ),
    ).toBe(true);

    const badFetch = vi.fn(async () => new Response('fail', { status: 500 }));
    expect(
      await dispatchGoogleSheetsLead(
        sampleRecord,
        { GOOGLE_SHEETS_WEBHOOK_URL: 'https://script.google.com/macros/s/demo/exec' },
        badFetch as unknown as typeof fetch,
      ),
    ).toBe(false);

    const throwFetch = vi.fn(async () => {
      throw new Error('timeout');
    });
    expect(
      await dispatchGoogleSheetsLead(
        sampleRecord,
        { GOOGLE_SHEETS_WEBHOOK_URL: 'https://script.google.com/macros/s/demo/exec' },
        throwFetch as unknown as typeof fetch,
      ),
    ).toBe(false);
  });

  it('sends Resend confirmation emails for residential, B2B, and gift leads with error handling', async () => {
    const quote = calculateQuote({
      mode: 'flat_rate',
      service: 'move_out',
      bedrooms: 2,
      bathrooms: 2,
    });
    const baseLead: LeadSubmissionPayload = {
      leadType: 'residential_quote',
      name: 'Jordan & "Sam"',
      phone: '(780) 710-1503',
      email: 'jordan@example.ca',
      postalCode: 'T6W',
      preferredDate: 'Dec 18 Morning',
      caslSmsConsent: true,
      quoteInput: { mode: 'flat_rate', service: 'move_out', bedrooms: 2, bathrooms: 2 },
    };

    expect(await sendCustomerConfirmationEmail(baseLead, 'LU-E1', quote)).toBe(false);
    expect(
      await sendCustomerConfirmationEmail(
        { ...baseLead, email: undefined },
        'LU-E1',
        quote,
        { RESEND_API_KEY: 're_test_key' },
      ),
    ).toBe(false);

    const sentBodies: Array<Record<string, unknown>> = [];
    const okFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      sentBodies.push(JSON.parse(String(init?.body)));
      return new Response('{"id":"email_1"}', { status: 200 });
    });

    expect(
      await sendCustomerConfirmationEmail(
        baseLead,
        'LU-E1',
        quote,
        { RESEND_API_KEY: 're_test_key', RESEND_FROM_EMAIL: 'Custom <hi@levelupcleaning.ca>' },
        okFetch as unknown as typeof fetch,
      ),
    ).toBe(true);
    expect(String(sentBodies[0].html)).toContain('Dec 18 Morning');
    expect(String(sentBodies[0].html)).toContain('Jordan &amp; &quot;Sam&quot;');

    expect(
      await sendCustomerConfirmationEmail(
        { ...baseLead, preferredDate: undefined },
        'LU-E2',
        quote,
        { RESEND_API_KEY: 're_test_key' },
        okFetch as unknown as typeof fetch,
      ),
    ).toBe(true);
    expect(String(sentBodies[1].html)).toContain('Flexible — we will confirm via SMS');

    expect(
      await sendCustomerConfirmationEmail(
        {
          ...baseLead,
          leadType: 'b2b_partner',
          b2bDetails: {
            companyOrRole: 'realtor',
            propertiesCount: 5,
            preferredTurnoverWindow: '11am–3pm',
            monthlyFrequency: 'Weekly',
          },
        },
        'LU-B2B1',
        quote,
        { RESEND_API_KEY: 're_test_key' },
        okFetch as unknown as typeof fetch,
      ),
    ).toBe(true);
    expect(String(sentBodies[2].html)).toContain('Your LevelUp B2B Partner Inquiry Is In');

    expect(
      await sendCustomerConfirmationEmail(
        {
          ...baseLead,
          leadType: 'gift_certificate',
          giftDetails: {
            amountCad: 250,
            recipientName: 'Sarah',
            deliveryMethod: 'printable_pdf',
          },
        },
        'LU-GIFT1',
        quote,
        { RESEND_API_KEY: 're_test_key' },
        okFetch as unknown as typeof fetch,
      ),
    ).toBe(true);
    expect(String(sentBodies[3].html)).toContain('Your LevelUp Gift Certificate Request Is Received');

    const failFetch = vi.fn(async () => {
      throw new Error('Resend unreachable');
    });
    expect(
      await sendCustomerConfirmationEmail(
        baseLead,
        'LU-ERR',
        quote,
        { RESEND_API_KEY: 're_test_key' },
        failFetch as unknown as typeof fetch,
      ),
    ).toBe(false);
  });

  it('sends Resend owner notification emails to LEAD_NOTIFY_EMAIL or default fallback even when customer email is blank', async () => {
    expect(await sendAdminNotificationEmail(sampleRecord)).toBe(false);

    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const okFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return new Response('{"id":"admin_email_1"}', { status: 200 });
    });

    const recordWithoutEmail: LeadLedgerRecord = {
      ...sampleRecord,
      email: undefined,
      preferredDate: undefined,
      notes: undefined,
      snapPhotosCount: 0,
    };

    expect(
      await sendAdminNotificationEmail(
        recordWithoutEmail,
        { RESEND_API_KEY: 're_owner_key' },
        okFetch as unknown as typeof fetch,
      ),
    ).toBe(true);
    expect(calls[0].body.to).toEqual(['hello@levelupcleaning.ca']);
    expect(calls[0].body.reply_to).toBeUndefined();
    expect(String(calls[0].body.html)).toContain('Not provided');

    expect(
      await sendAdminNotificationEmail(
        {
          ...sampleRecord,
          notes: 'Side gate <1234>',
          b2bDetails: {
            companyOrRole: 'property_manager',
            propertiesCount: 12,
            preferredTurnoverWindow: '11am-3pm',
            monthlyFrequency: 'Weekly',
          },
          giftDetails: {
            amountCad: 300,
            recipientName: 'Alex',
            deliveryMethod: 'email',
          },
          snapPhotosCount: 2,
        },
        {
          RESEND_API_KEY: 're_owner_key',
          LEAD_NOTIFY_EMAIL: 'owner@levelupcleaning.ca',
          RESEND_FROM_EMAIL: 'Alerts <alerts@levelupcleaning.ca>',
        },
        okFetch as unknown as typeof fetch,
      ),
    ).toBe(true);
    expect(calls[1].body.to).toEqual(['owner@levelupcleaning.ca']);
    expect(calls[1].body.from).toBe('Alerts <alerts@levelupcleaning.ca>');
    expect(calls[1].body.reply_to).toBe('jordan@example.ca');
    expect(String(calls[1].body.html)).toContain('Side gate &lt;1234&gt;');
    expect(String(calls[1].body.html)).toContain('property_manager');
    expect(String(calls[1].body.html)).toContain('$300 CAD for Alex');
    expect(String(calls[1].body.html)).toContain('Snap &amp; Lock Photos:</strong> 2');

    const httpFailFetch = vi.fn(async () => new Response('Forbidden', { status: 403 }));
    expect(
      await sendAdminNotificationEmail(
        sampleRecord,
        { RESEND_API_KEY: 're_owner_key' },
        httpFailFetch as unknown as typeof fetch,
      ),
    ).toBe(false);

    const networkFailFetch = vi.fn(async () => {
      throw new Error('Resend network error');
    });
    expect(
      await sendAdminNotificationEmail(
        sampleRecord,
        { RESEND_API_KEY: 're_owner_key' },
        networkFailFetch as unknown as typeof fetch,
      ),
    ).toBe(false);
  });

  it('dispatches structured Web3Forms and Formspree form webhooks for residential, B2B, and gift leads', async () => {
    expect(await dispatchWebhookFormProvider(sampleRecord)).toBe(false);

    const captured: Array<{ url: string; init?: RequestInit }> = [];
    const okFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      captured.push({ url: String(url), init });
      return new Response('{"success":true}', { status: 200 });
    });

    expect(
      await dispatchWebhookFormProvider(
        {
          ...sampleRecord,
          email: undefined,
          preferredDate: undefined,
          notes: undefined,
        },
        { WEB3FORMS_ACCESS_KEY: 'w3f_key_123' },
        okFetch as unknown as typeof fetch,
      ),
    ).toBe(true);
    expect(captured[0].url).toBe('https://api.web3forms.com/submit');
    const w3fPayload = JSON.parse(String(captured[0].init?.body));
    expect(w3fPayload).toMatchObject({
      access_key: 'w3f_key_123',
      subject: 'New LevelUp Lead #LU-LEDGER1 — Move-Out / Move-In Inspection Clean ($285 CAD)',
      from_name: 'LevelUp Cleaning Website',
      name: sampleRecord.name,
      phone: sampleRecord.phone,
      email: '',
      area: 'Windermere (T6W)',
      service: sampleRecord.serviceTitle,
      total_cad: sampleRecord.finalPreTaxCad,
      preferred_date: 'Flexible',
      notes: '',
      lead_id: sampleRecord.leadId,
      lead_type: 'residential_quote',
    });
    expect(w3fPayload.replyto).toBeUndefined();
    expect(String(w3fPayload.quote_summary)).toContain('$285 CAD');

    expect(
      await dispatchWebhookFormProvider(
        {
          ...sampleRecord,
          leadType: 'b2b_partner',
          b2bDetails: {
            companyOrRole: 'realtor',
            propertiesCount: 6,
            preferredTurnoverWindow: '11am-3pm',
            monthlyFrequency: 'Weekly',
          },
          notes: 'Door code 4455',
        },
        {
          WEB3FORMS_ACCESS_KEY: 'w3f_key_456',
          FORMSPREE_ENDPOINT: 'https://formspree.io/f/xyzabc',
        },
        okFetch as unknown as typeof fetch,
      ),
    ).toBe(true);
    const b2bW3f = JSON.parse(String(captured[1].init?.body));
    expect(b2bW3f.replyto).toBe('jordan@example.ca');
    expect(String(b2bW3f.quote_summary)).toContain('B2B Partner (realtor)');

    expect(
      await dispatchWebhookFormProvider(
        {
          ...sampleRecord,
          leadType: 'gift_certificate',
          giftDetails: {
            amountCad: 300,
            recipientName: 'Sarah',
            deliveryMethod: 'email',
          },
        },
        { WEB3FORMS_ACCESS_KEY: 'w3f_key_789' },
        okFetch as unknown as typeof fetch,
      ),
    ).toBe(true);
    const giftW3f = JSON.parse(String(captured[3].init?.body));
    expect(String(giftW3f.quote_summary)).toContain('Gift Certificate — $300 CAD for Sarah');

    const formspreeCall = captured.find((c) => c.url === 'https://formspree.io/f/xyzabc');
    expect(formspreeCall).toBeDefined();
    expect((formspreeCall?.init?.headers as Record<string, string>)?.Accept).toBe('application/json');
    expect(JSON.parse(String(formspreeCall?.init?.body)).leadId).toBe(sampleRecord.leadId);

    const partialFailFetch = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('web3forms.com')) {
        throw new Error('Web3Forms timeout');
      }
      return new Response('{"ok":true}', { status: 200 });
    });
    expect(
      await dispatchWebhookFormProvider(
        sampleRecord,
        {
          WEB3FORMS_ACCESS_KEY: 'w3f_key',
          FORMSPREE_ENDPOINT: 'https://formspree.io/f/xyzabc',
        },
        partialFailFetch as unknown as typeof fetch,
      ),
    ).toBe(true);

    const allFailFetch = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('web3forms.com')) {
        return new Response('bad', { status: 500 });
      }
      throw new Error('Formspree network down');
    });
    expect(
      await dispatchWebhookFormProvider(
        sampleRecord,
        {
          WEB3FORMS_ACCESS_KEY: 'w3f_key',
          FORMSPREE_ENDPOINT: 'https://formspree.io/f/xyzabc',
        },
        allFailFetch as unknown as typeof fetch,
      ),
    ).toBe(false);
  });
});

describe('tracking.ts — Browser Meta Pixel & Google Ads tracking plus SSR safety guard', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).window;
  });

  it('no-ops cleanly in non-browser SSR environments', () => {
    delete (globalThis as Record<string, unknown>).window;
    expect(() =>
      initAdTracking({ metaPixelId: 'px_ssr', googleAdsId: 'AW-SSR' }),
    ).not.toThrow();
    expect(() =>
      trackClientViewContent({
        contentName: 'Move-Out',
        contentCategory: 'move_out',
        valueCad: 310,
        eventId: 'evt-ssr',
      }),
    ).not.toThrow();
    expect(() =>
      trackClientLeadConversion({
        leadId: 'LU-SSR',
        valueCad: 310,
        service: 'move_out',
      }),
    ).not.toThrow();
  });

  it('initializes pixels once and dispatches ViewContent and Lead conversions to fbq and gtag', () => {
    const fbq = vi.fn();
    const gtag = vi.fn();
    (globalThis as Record<string, unknown>).window = {
      fbq,
      gtag,
      __LEVELUP_TRACKING: { googleAdsLeadLabel: 'initial_label' },
    };

    initAdTracking({ metaPixelId: 'px_12345', googleAdsId: 'AW-98765' });
    initAdTracking({ metaPixelId: 'px_12345', googleAdsId: 'AW-98765' });

    expect(fbq).toHaveBeenCalledTimes(2);
    expect(fbq).toHaveBeenNthCalledWith(1, 'init', 'px_12345');
    expect(fbq).toHaveBeenNthCalledWith(2, 'track', 'PageView');
    expect(gtag).toHaveBeenCalledTimes(1);
    expect(gtag).toHaveBeenCalledWith('config', 'AW-98765');

    trackClientViewContent({
      contentName: 'Move-Out Cleaning',
      contentCategory: 'move_out',
      valueCad: 285.456,
      eventId: 'vc-1',
    });
    expect(fbq).toHaveBeenCalledWith(
      'track',
      'ViewContent',
      {
        content_name: 'Move-Out Cleaning',
        content_category: 'move_out',
        value: 285.46,
        currency: 'CAD',
      },
      { eventID: 'vc-1' },
    );
    expect(gtag).toHaveBeenCalledWith('event', 'view_item', {
      currency: 'CAD',
      value: 285.46,
      items: [{ item_name: 'Move-Out Cleaning', item_category: 'move_out' }],
    });

    trackClientLeadConversion({
      leadId: 'LU-TRK1',
      valueCad: 310,
      service: 'move_out',
    });
    expect(fbq).toHaveBeenCalledWith(
      'track',
      'Lead',
      {
        value: 310,
        currency: 'CAD',
        content_name: 'move_out',
        content_category: 'move_out',
      },
      { eventID: 'LU-TRK1' },
    );
    expect(gtag).toHaveBeenCalledWith('event', 'conversion', {
      send_to: 'AW-98765/initial_label',
      value: 310,
      currency: 'CAD',
      transaction_id: 'LU-TRK1',
    });

    (globalThis as Record<string, unknown>).window = {
      fbq,
      gtag,
      __LEVELUP_TRACKING: { googleAdsId: 'AW-ONLY' },
    };
    trackClientLeadConversion({
      leadId: 'LU-TRK2',
      valueCad: Number.NaN,
      service: 'deep_clean',
    });
    expect(gtag).toHaveBeenCalledWith('event', 'generate_lead', {
      value: 0,
      currency: 'CAD',
      transaction_id: 'LU-TRK2',
      service: 'deep_clean',
    });

    (globalThis as Record<string, unknown>).window = {};
    expect(() => initAdTracking()).not.toThrow();
    expect(() =>
      trackClientViewContent({
        contentName: 'Empty',
        contentCategory: 'regular',
        valueCad: Number.NaN,
        eventId: 'vc-2',
      }),
    ).not.toThrow();
    expect(() =>
      trackClientLeadConversion({
        leadId: 'LU-TRK3',
        valueCad: 120,
        service: 'regular',
      }),
    ).not.toThrow();
  });
});
