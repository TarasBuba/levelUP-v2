import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  onRequestOptions as leadOptions,
  onRequestPost as leadPost,
} from '../functions/api/lead';
import { onRequestGet as slotsGet } from '../functions/api/slots';
import {
  constantTimeEqual,
  onRequestPost as telegramPost,
} from '../functions/api/telegram-callback';
import { resetInMemoryRateLimitStore } from '../src/lib/rate-limit';

describe('functions/api/lead.ts — CORS allowlist, origin spoofing 403, rate limit 429, and POST lead endpoint', () => {
  const validPayload = {
    name: 'Alex Mercer',
    phone: '(780) 710-1503',
    email: 'alex@example.ca',
    postalCode: 'T6W 1A2',
    caslSmsConsent: true,
    formStartedAtMs: Date.now() - 5000,
    quoteInput: {
      mode: 'flat_rate',
      service: 'move_out',
      bedrooms: 2,
      bathrooms: 2,
    },
  };

  beforeEach(() => {
    resetInMemoryRateLimitStore();
  });

  it('handles OPTIONS CORS preflight with dynamic allowlisted origin reflection and rejects disallowed origin with 403', async () => {
    const defaultRes = await leadOptions();
    expect(defaultRes.status).toBe(204);
    expect(defaultRes.headers.get('Access-Control-Allow-Origin')).toBe('https://levelupcleaning.ca');
    expect(defaultRes.headers.get('Access-Control-Allow-Methods')).toContain('POST');

    const pagesDevRes = await leadOptions({
      request: new Request('https://levelupcleaning.ca/api/lead', {
        method: 'OPTIONS',
        headers: { Origin: 'https://branch-123.levelup.pages.dev' },
      }),
    });
    expect(pagesDevRes.status).toBe(204);
    expect(pagesDevRes.headers.get('Access-Control-Allow-Origin')).toBe(
      'https://branch-123.levelup.pages.dev',
    );
    expect(pagesDevRes.headers.get('Vary')).toBe('Origin');

    const badOriginRes = await leadOptions({
      request: new Request('https://levelupcleaning.ca/api/lead', {
        method: 'OPTIONS',
        headers: { Origin: 'https://evil.example' },
      }),
    });
    expect(badOriginRes.status).toBe(403);
  });

  it('rejects disallowed Origin header with 403 and enforces rate limit 429 with Retry-After: 600', async () => {
    const spoofedReq = new Request('https://levelupcleaning.ca/api/lead', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil-attacker.example',
      },
      body: JSON.stringify(validPayload),
    });
    const spoofedRes = await leadPost({ request: spoofedReq, env: {} });
    expect(spoofedRes.status).toBe(403);
    expect((await spoofedRes.json()).error).toBe('Origin not allowed.');

    for (let i = 0; i < 5; i += 1) {
      const okReq = new Request('https://levelupcleaning.ca/api/lead', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://www.levelupcleaning.ca',
          'CF-Connecting-IP': '198.51.100.88',
        },
        body: JSON.stringify(validPayload),
      });
      const res = await leadPost({ request: okReq, env: {} });
      expect(res.status).toBe(200);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://www.levelupcleaning.ca');
    }

    const sixthReq = new Request('https://levelupcleaning.ca/api/lead', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://www.levelupcleaning.ca',
        'CF-Connecting-IP': '198.51.100.88',
      },
      body: JSON.stringify(validPayload),
    });
    const rateLimitedRes = await leadPost({ request: sixthReq, env: {} });
    expect(rateLimitedRes.status).toBe(429);
    expect(rateLimitedRes.headers.get('Retry-After')).toBe('600');
    const rateLimitedJson = await rateLimitedRes.json();
    expect(rateLimitedJson.ok).toBe(false);
    expect(rateLimitedJson.error).toContain('+1 (780) 710-1503');
  });

  it('returns 400 on oversized content-length, malformed JSON, and invalid payload', async () => {
    const oversizedReq = new Request('https://levelupcleaning.ca/api/lead', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': '9000000',
        'CF-Connecting-IP': '198.51.100.1',
      },
      body: '{}',
    });
    const oversizedRes = await leadPost({ request: oversizedReq, env: {} });
    expect(oversizedRes.status).toBe(400);
    expect((await oversizedRes.json()).error).toContain('exceeds maximum');

    const badJsonReq = new Request('https://levelupcleaning.ca/api/lead', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.2',
      },
      body: '{not-valid-json',
    });
    const badJsonRes = await leadPost({ request: badJsonReq, env: {} });
    expect(badJsonRes.status).toBe(400);
    expect((await badJsonRes.json()).error).toBe('Malformed JSON body.');

    const invalidDemoReq = new Request('https://levelupcleaning.ca/api/lead', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.3',
      },
      body: JSON.stringify({ ...validPayload, caslSmsConsent: false }),
    });
    const invalidDemoRes = await leadPost({ request: invalidDemoReq, env: {} });
    expect(invalidDemoRes.status).toBe(400);
    expect((await invalidDemoRes.json()).mode).toBe('demo');

    const invalidLiveReq = new Request('https://levelupcleaning.ca/api/lead', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.4',
      },
      body: JSON.stringify({ ...validPayload, caslSmsConsent: false }),
    });
    const invalidLiveRes = await leadPost({
      request: invalidLiveReq,
      env: { TELEGRAM_BOT_TOKEN: 'tok', TELEGRAM_CHAT_ID: '-100123456' },
    });
    expect(invalidLiveRes.status).toBe(400);
    expect((await invalidLiveRes.json()).mode).toBe('live');

    const invalidCapiLiveReq = new Request('https://levelupcleaning.ca/api/lead', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.5',
      },
      body: JSON.stringify({ ...validPayload, caslSmsConsent: false }),
    });
    const invalidCapiLiveRes = await leadPost({
      request: invalidCapiLiveReq,
      env: { META_PIXEL_ID: 'px1', META_CAPI_TOKEN: 'tok1' },
    });
    expect(invalidCapiLiveRes.status).toBe(400);
    expect((await invalidCapiLiveRes.json()).mode).toBe('live');
  });

  it('returns 200 LeadSubmissionResult with CF-Connecting-IP, X-Forwarded-For, waitUntil, and live channels', async () => {
    const req1 = new Request('https://levelupcleaning.ca/api/lead', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.12',
        'User-Agent': 'VitestAgent/1.0',
        Referer: 'https://levelupcleaning.ca/lp/move-out',
      },
      body: JSON.stringify(validPayload),
    });

    const res1 = await leadPost({ request: req1, env: {}, waitUntil: vi.fn() });
    expect(res1.status).toBe(200);
    const json1 = await res1.json();
    expect(json1.ok).toBe(true);
    expect(json1.leadId).toMatch(/^LU-/);
    expect(json1.finalPreTaxCad).toBe(294);

    const req2 = new Request('https://levelupcleaning.ca/api/lead', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': '203.0.113.5, 10.0.0.1',
      },
      body: JSON.stringify(validPayload),
    });
    const res2 = await leadPost({ request: req2, env: {} });
    expect(res2.status).toBe(200);

    const dispatchedUrls: string[] = [];
    const mockFetch = vi.fn(async (url: string | URL | Request) => {
      dispatchedUrls.push(String(url));
      return new Response('{"ok":true}', { status: 200 });
    });

    const liveReq = new Request('https://levelupcleaning.ca/api/lead', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'http://localhost:4321',
        'CF-Connecting-IP': '198.51.100.99',
      },
      body: JSON.stringify(validPayload),
    });
    const liveRes = await leadPost({
      request: liveReq,
      env: {
        TELEGRAM_BOT_TOKEN: 'bot_tok',
        TELEGRAM_CHAT_ID: '-100555666',
        TELEGRAM_TOPIC_ID: '14',
        RESEND_API_KEY: 're_live',
        LEAD_NOTIFY_EMAIL: 'dispatch@levelupcleaning.ca',
        WEB3FORMS_ACCESS_KEY: 'w3f_live',
        FORMSPREE_ENDPOINT: 'https://formspree.io/f/test',
      },
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(liveRes.status).toBe(200);
    expect(liveRes.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:4321');
    const liveJson = await liveRes.json();
    expect(liveJson.mode).toBe('live');
    expect(liveJson.telegramDispatched).toBe(true);
    expect(liveJson.confirmationEmailSent).toBe(true);
    expect(liveJson.adminEmailSent).toBe(true);
    expect(liveJson.formProviderDispatched).toBe(true);
    expect(dispatchedUrls.some((u) => u.includes('api.telegram.org'))).toBe(true);
    expect(dispatchedUrls.some((u) => u.includes('api.resend.com/emails'))).toBe(true);
    expect(dispatchedUrls.some((u) => u.includes('api.web3forms.com/submit'))).toBe(true);
    expect(dispatchedUrls.some((u) => u.includes('formspree.io/f/test'))).toBe(true);
  });
});

describe('functions/api/slots.ts — KV primary, Upstash fallback, and default open-slots endpoint', () => {
  it('reads KV override, falls back to Upstash Redis or default 3 slots, and recovers from errors', async () => {
    const req = new Request('https://levelupcleaning.ca/api/slots');

    const kvHitRes = await slotsGet({
      request: req,
      env: {
        LEVELUP_KV: {
          get: vi.fn(async () => '5'),
          put: vi.fn(async () => {}),
        },
      },
    });
    expect(kvHitRes.status).toBe(200);
    expect(kvHitRes.headers.get('Cache-Control')).toBe('public, max-age=60');
    expect(await kvHitRes.json()).toEqual({
      slots: 5,
      label: '5 open slots available in Edmonton this week',
      urgent: false,
    });

    const upstashHitRes = await slotsGet({
      request: req,
      env: {
        LEVELUP_KV: {
          get: vi.fn(async () => null),
          put: vi.fn(async () => {}),
        },
        UPSTASH_REDIS_REST_URL: 'https://redis.example/',
        UPSTASH_REDIS_REST_TOKEN: 'tok',
      },
      fetchImpl: vi.fn(async () => new Response('{"result":"2"}', { status: 200 })) as unknown as typeof fetch,
    });
    expect(upstashHitRes.status).toBe(200);
    expect((await upstashHitRes.json()).slots).toBe(2);

    const kvAbsentRes = await slotsGet({ request: req });
    expect(kvAbsentRes.status).toBe(200);
    expect((await kvAbsentRes.json()).slots).toBe(3);

    const kvErrorRes = await slotsGet({
      request: req,
      env: {
        LEVELUP_KV: {
          get: vi.fn(async () => {
            throw new Error('KV unavailable');
          }),
          put: vi.fn(async () => {}),
        },
      },
    });
    expect(kvErrorRes.status).toBe(200);
    expect((await kvErrorRes.json()).slots).toBe(3);
  });
});

describe('functions/api/telegram-callback.ts — Secret token, /slots KV/Upstash persistence, and zero payment actions', () => {
  const SECRET = 'whsec_levelup_test_secret';
  const GROUP_CHAT_ID = '-100999888777';

  function buildReq(body: string, tokenHeader?: string): Request {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (tokenHeader !== undefined) {
      headers['X-Telegram-Bot-Api-Secret-Token'] = tokenHeader;
    }
    return new Request('https://levelupcleaning.ca/api/telegram-callback', {
      method: 'POST',
      headers,
      body,
    });
  }

  it('compares webhook secrets in constant time and enforces 401/403/400 validation', async () => {
    expect(await constantTimeEqual('abc', 'abc')).toBe(true);
    expect(await constantTimeEqual('abc', 'abd')).toBe(false);
    expect(await constantTimeEqual(undefined as unknown as string, '')).toBe(true);
    expect(await constantTimeEqual('', undefined as unknown as string)).toBe(true);

    const r1 = await telegramPost({ request: buildReq('{}', SECRET), env: {} });
    expect(r1.status).toBe(401);

    const r2 = await telegramPost({
      request: buildReq('{}'),
      env: { TELEGRAM_WEBHOOK_SECRET: SECRET },
    });
    expect(r2.status).toBe(401);

    const r3 = await telegramPost({
      request: buildReq('{}', 'short'),
      env: { TELEGRAM_WEBHOOK_SECRET: SECRET },
    });
    expect(r3.status).toBe(403);

    const r4 = await telegramPost({
      request: buildReq('{}', 'X'.repeat(SECRET.length)),
      env: { TELEGRAM_WEBHOOK_SECRET: SECRET },
    });
    expect(r4.status).toBe(403);

    const r5 = await telegramPost({
      request: buildReq('{bad', SECRET),
      env: { TELEGRAM_WEBHOOK_SECRET: SECRET },
    });
    expect(r5.status).toBe(400);
  });

  it('ignores legacy callback_query payment buttons without dispatching Meta CAPI Purchase', async () => {
    const fetchSpy = vi.fn();
    const res = await telegramPost({
      request: buildReq(
        JSON.stringify({
          callback_query: {
            id: 'cb_legacy',
            from: { id: 12345 },
            data: 'paid:LU-LEGACY:310:move_out',
          },
        }),
        SECRET,
      ),
      env: {
        TELEGRAM_WEBHOOK_SECRET: SECRET,
        TELEGRAM_BOT_TOKEN: 'bot_tok',
        TELEGRAM_CHAT_ID: GROUP_CHAT_ID,
      },
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, action: 'ignored' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('handles /slots authorization via TELEGRAM_CHAT_ID, persists to KV or Upstash, and never lies on demo/no-KV state', async () => {
    const missingChatConfig = await telegramPost({
      request: buildReq(
        JSON.stringify({ message: { from: { id: 12345 }, chat: { id: 12345 }, text: '/slots 4' } }),
        SECRET,
      ),
      env: { TELEGRAM_WEBHOOK_SECRET: SECRET },
    });
    expect(missingChatConfig.status).toBe(403);

    const unauthMsg = await telegramPost({
      request: buildReq(
        JSON.stringify({ message: { from: { id: 12345 }, chat: { id: 12345 }, text: '/slots 4' } }),
        SECRET,
      ),
      env: { TELEGRAM_WEBHOOK_SECRET: SECRET, TELEGRAM_CHAT_ID: GROUP_CHAT_ID },
    });
    expect(unauthMsg.status).toBe(403);

    const missingChatAndSender = await telegramPost({
      request: buildReq(JSON.stringify({ message: { text: '/slots 4' } }), SECRET),
      env: { TELEGRAM_WEBHOOK_SECRET: SECRET, TELEGRAM_CHAT_ID: GROUP_CHAT_ID },
    });
    expect(missingChatAndSender.status).toBe(403);

    const textlessMsg = await telegramPost({
      request: buildReq(
        JSON.stringify({ message: { from: { id: 42 }, chat: { id: GROUP_CHAT_ID } } }),
        SECRET,
      ),
      env: { TELEGRAM_WEBHOOK_SECRET: SECRET, TELEGRAM_CHAT_ID: GROUP_CHAT_ID },
    });
    expect(textlessMsg.status).toBe(200);
    expect(await textlessMsg.json()).toEqual({ ok: true, action: 'ignored' });

    const normalMsg = await telegramPost({
      request: buildReq(
        JSON.stringify({
          message: { from: { id: 777001 }, chat: { id: 999 }, text: 'Great job today!' },
        }),
        SECRET,
      ),
      env: { TELEGRAM_WEBHOOK_SECRET: SECRET, TELEGRAM_CHAT_ID: '777001' },
    });
    expect(normalMsg.status).toBe(200);
    expect(await normalMsg.json()).toEqual({ ok: true, action: 'ignored' });

    const badSlots = await telegramPost({
      request: buildReq(
        JSON.stringify({
          message: { from: { id: 42 }, chat: { id: GROUP_CHAT_ID }, text: '/slots 15' },
        }),
        SECRET,
      ),
      env: { TELEGRAM_WEBHOOK_SECRET: SECRET, TELEGRAM_CHAT_ID: GROUP_CHAT_ID },
    });
    expect(badSlots.status).toBe(400);

    const kvPut = vi.fn(async () => {});
    const sentReplies: Array<Record<string, unknown>> = [];
    const replyFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      if (init?.body && typeof init.body === 'string' && init.body.startsWith('{')) {
        sentReplies.push(JSON.parse(init.body));
      }
      return new Response('{"ok":true}', { status: 200 });
    });

    const okKvSlots = await telegramPost({
      request: buildReq(
        JSON.stringify({
          message: {
            from: { id: 42 },
            chat: { id: GROUP_CHAT_ID },
            message_thread_id: 77,
            text: '/slots 5',
          },
        }),
        SECRET,
      ),
      env: {
        TELEGRAM_WEBHOOK_SECRET: SECRET,
        TELEGRAM_BOT_TOKEN: 'bot_tok',
        TELEGRAM_CHAT_ID: GROUP_CHAT_ID,
        LEVELUP_KV: { get: vi.fn(async () => '5'), put: kvPut },
      },
      fetchImpl: replyFetch as unknown as typeof fetch,
    });
    expect(okKvSlots.status).toBe(200);
    expect(await okKvSlots.json()).toEqual({
      ok: true,
      action: 'slots_updated',
      slots: 5,
      persisted: true,
      backend: 'kv',
    });
    expect(kvPut).toHaveBeenCalledWith('weekly_open_slots', '5');
    expect(sentReplies[0].message_thread_id).toBe(77);
    expect(String(sentReplies[0].text)).toContain('updated to 5 (Cloudflare KV)');

    sentReplies.length = 0;
    const upstashSlots = await telegramPost({
      request: buildReq(
        JSON.stringify({
          message: {
            from: { id: 42 },
            chat: { id: GROUP_CHAT_ID },
            text: '/slots@LevelUpBot 2',
          },
        }),
        SECRET,
      ),
      env: {
        TELEGRAM_WEBHOOK_SECRET: SECRET,
        TELEGRAM_BOT_TOKEN: 'bot_tok',
        TELEGRAM_CHAT_ID: GROUP_CHAT_ID,
        TELEGRAM_TOPIC_ID: '18',
        UPSTASH_REDIS_REST_URL: 'https://redis.example',
        UPSTASH_REDIS_REST_TOKEN: 'tok',
      },
      fetchImpl: replyFetch as unknown as typeof fetch,
    });
    expect(upstashSlots.status).toBe(200);
    expect(await upstashSlots.json()).toEqual({
      ok: true,
      action: 'slots_updated',
      slots: 2,
      persisted: true,
      backend: 'upstash',
    });
    expect(sentReplies[0].message_thread_id).toBe(18);
    expect(String(sentReplies[0].text)).toContain('updated to 2 (Upstash Redis)');

    sentReplies.length = 0;
    const noKvSlots = await telegramPost({
      request: buildReq(
        JSON.stringify({
          message: {
            from: { id: 42 },
            chat: { id: GROUP_CHAT_ID },
            text: '/slots 0',
          },
        }),
        SECRET,
      ),
      env: {
        TELEGRAM_WEBHOOK_SECRET: SECRET,
        TELEGRAM_BOT_TOKEN: 'bot_tok',
        TELEGRAM_CHAT_ID: GROUP_CHAT_ID,
      },
      fetchImpl: replyFetch as unknown as typeof fetch,
    });
    expect(noKvSlots.status).toBe(200);
    expect(await noKvSlots.json()).toEqual({
      ok: true,
      action: 'slots_not_persisted',
      slots: 0,
      persisted: false,
      backend: 'none',
    });
    expect(String(sentReplies[0].text).toLowerCase()).not.toContain('updated');
    expect(String(sentReplies[0].text)).toContain('demo/no-KV');

    const errReplyFetch = vi.fn(async () => {
      throw new Error('Reply network fail');
    });
    const errReplyRes = await telegramPost({
      request: buildReq(
        JSON.stringify({
          message: { from: { id: 42 }, chat: { id: GROUP_CHAT_ID }, text: '/slots 1' },
        }),
        SECRET,
      ),
      env: {
        TELEGRAM_WEBHOOK_SECRET: SECRET,
        TELEGRAM_BOT_TOKEN: 'bot_tok',
        TELEGRAM_CHAT_ID: GROUP_CHAT_ID,
      },
      fetchImpl: errReplyFetch as unknown as typeof fetch,
    });
    expect(errReplyRes.status).toBe(200);

    const noBotSlots = await telegramPost({
      request: buildReq(
        JSON.stringify({
          message: { from: { id: 42 }, chat: { id: GROUP_CHAT_ID }, text: '/slots 3' },
        }),
        SECRET,
      ),
      env: {
        TELEGRAM_WEBHOOK_SECRET: SECRET,
        TELEGRAM_CHAT_ID: GROUP_CHAT_ID,
      },
    });
    expect(noBotSlots.status).toBe(200);

    const emptyUpdate = await telegramPost({
      request: buildReq('{}', SECRET),
      env: { TELEGRAM_WEBHOOK_SECRET: SECRET },
    });
    expect(emptyUpdate.status).toBe(200);
    expect(await emptyUpdate.json()).toEqual({ ok: true, action: 'ignored' });
  });

  it('replies to authorized /start and /status commands with HTML status, open slots label, and /slots usage', async () => {
    const sentReplies: Array<Record<string, unknown>> = [];
    const replyFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      if (init?.body && typeof init.body === 'string' && init.body.startsWith('{')) {
        sentReplies.push(JSON.parse(init.body));
      }
      return new Response('{"ok":true}', { status: 200 });
    });

    const unauthStart = await telegramPost({
      request: buildReq(
        JSON.stringify({
          message: { from: { id: 12345 }, chat: { id: 12345 }, text: '/start' },
        }),
        SECRET,
      ),
      env: {
        TELEGRAM_WEBHOOK_SECRET: SECRET,
        TELEGRAM_BOT_TOKEN: 'bot_tok',
        TELEGRAM_CHAT_ID: GROUP_CHAT_ID,
      },
      fetchImpl: replyFetch as unknown as typeof fetch,
    });
    expect(unauthStart.status).toBe(403);
    expect(sentReplies).toHaveLength(0);

    const plainStartRes = await telegramPost({
      request: buildReq(
        JSON.stringify({
          message: {
            from: { id: 42 },
            chat: { id: GROUP_CHAT_ID },
            message_thread_id: 91,
            text: '/start',
          },
        }),
        SECRET,
      ),
      env: {
        TELEGRAM_WEBHOOK_SECRET: SECRET,
        TELEGRAM_BOT_TOKEN: 'bot_tok',
        TELEGRAM_CHAT_ID: GROUP_CHAT_ID,
        LEVELUP_KV: { get: vi.fn(async () => '4'), put: vi.fn(async () => {}) },
      },
      fetchImpl: replyFetch as unknown as typeof fetch,
    });
    expect(plainStartRes.status).toBe(200);
    expect(await plainStartRes.json()).toEqual({
      ok: true,
      action: 'status_replied',
      slots: 4,
      label: '4 open slots available in Edmonton this week',
    });
    expect(sentReplies).toHaveLength(1);
    expect(sentReplies[0].chat_id).toBe(GROUP_CHAT_ID);
    expect(sentReplies[0].message_thread_id).toBe(91);
    expect(sentReplies[0].parse_mode).toBe('HTML');
    expect(String(sentReplies[0].text)).toContain('LevelUp Cleaning Edmonton');
    expect(String(sentReplies[0].text)).toContain('4 open slots available in Edmonton this week');
    expect(String(sentReplies[0].text)).toContain('/slots &lt;0-9&gt;');

    sentReplies.length = 0;
    const mentionStartRes = await telegramPost({
      request: buildReq(
        JSON.stringify({
          message: {
            from: { id: 42 },
            chat: { id: GROUP_CHAT_ID },
            text: '/START@level_up_client_bot',
          },
        }),
        SECRET,
      ),
      env: {
        TELEGRAM_WEBHOOK_SECRET: SECRET,
        TELEGRAM_BOT_TOKEN: 'bot_tok',
        TELEGRAM_CHAT_ID: GROUP_CHAT_ID,
        TELEGRAM_TOPIC_ID: '22',
      },
      fetchImpl: replyFetch as unknown as typeof fetch,
    });
    expect(mentionStartRes.status).toBe(200);
    expect(await mentionStartRes.json()).toEqual({
      ok: true,
      action: 'status_replied',
      slots: 3,
      label: '3 open slots left in Edmonton this week',
    });
    expect(sentReplies).toHaveLength(1);
    expect(sentReplies[0].message_thread_id).toBe(22);
    expect(sentReplies[0].parse_mode).toBe('HTML');
    expect(String(sentReplies[0].text)).toContain('3 open slots left in Edmonton this week');

    sentReplies.length = 0;
    const statusMentionRes = await telegramPost({
      request: buildReq(
        JSON.stringify({
          message: {
            from: { id: 42 },
            chat: { id: GROUP_CHAT_ID },
            text: '/status@level_up_client_bot',
          },
        }),
        SECRET,
      ),
      env: {
        TELEGRAM_WEBHOOK_SECRET: SECRET,
        TELEGRAM_BOT_TOKEN: 'bot_tok',
        TELEGRAM_CHAT_ID: GROUP_CHAT_ID,
        LEVELUP_KV: { get: vi.fn(async () => '1'), put: vi.fn(async () => {}) },
      },
      fetchImpl: replyFetch as unknown as typeof fetch,
    });
    expect(statusMentionRes.status).toBe(200);
    expect(await statusMentionRes.json()).toEqual({
      ok: true,
      action: 'status_replied',
      slots: 1,
      label: 'Only 1 open slot left in Edmonton this week',
    });
    expect(sentReplies).toHaveLength(1);
    expect(sentReplies[0].parse_mode).toBe('HTML');
    expect(String(sentReplies[0].text)).toContain('Only 1 open slot left in Edmonton this week');
    expect(String(sentReplies[0].text)).toContain('/slots 3');

    const statusNoBotRes = await telegramPost({
      request: buildReq(
        JSON.stringify({
          message: {
            from: { id: 42 },
            chat: { id: GROUP_CHAT_ID },
            text: '/status',
          },
        }),
        SECRET,
      ),
      env: {
        TELEGRAM_WEBHOOK_SECRET: SECRET,
        TELEGRAM_CHAT_ID: GROUP_CHAT_ID,
      },
    });
    expect(statusNoBotRes.status).toBe(200);
    expect(await statusNoBotRes.json()).toEqual({
      ok: true,
      action: 'status_replied',
      slots: 3,
      label: '3 open slots left in Edmonton this week',
    });
  });
});
