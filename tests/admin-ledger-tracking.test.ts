import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildSignedAdminUrl,
  constantTimeEqual,
  createSignedAdminToken,
  verifySignedAdminToken,
} from '../src/lib/admin-signing';
import {
  dispatchGoogleSheetsLead,
  saveLeadRecord,
  sendCustomerConfirmationEmail,
  type LeadLedgerRecord,
} from '../src/lib/lead-ledger';
import { calculateQuote } from '../src/lib/pricing';
import {
  initAdTracking,
  trackClientLeadConversion,
  trackClientViewContent,
} from '../src/lib/tracking';
import type { LeadSubmissionPayload } from '../src/types/contracts';

async function signSegment(segment: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = new Uint8Array(await globalThis.crypto.subtle.sign('HMAC', key, enc.encode(segment)));
  let bin = '';
  for (let i = 0; i < sig.length; i += 1) {
    bin += String.fromCharCode(sig[i]);
  }
  return globalThis.btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function encodeBase64UrlJson(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return globalThis.btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

describe('admin-signing.ts — HMAC-SHA256 tokens, constant-time compare, and signed admin URLs', () => {
  const SECRET = 'super_secret_admin_signing_key_2026';

  it('compares strings in constant time across equal, unequal, different-length, and nullish values', async () => {
    expect(await constantTimeEqual('abc123', 'abc123')).toBe(true);
    expect(await constantTimeEqual('abc123', 'abc124')).toBe(false);
    expect(await constantTimeEqual('short', 'much_longer_value')).toBe(false);
    expect(await constantTimeEqual(undefined as unknown as string, '')).toBe(true);
  });

  it('creates, signs, builds URLs, and verifies valid and invalid admin action tokens', async () => {
    await expect(
      createSignedAdminToken({ action: 'confirm_price', leadId: 'LU-1' }, '   '),
    ).rejects.toThrow('Admin signing secret is required.');

    const nowUnix = 1_800_000_000;
    const tokenWithExp = await createSignedAdminToken(
      {
        action: 'confirm_price',
        leadId: 'LU-100',
        amountCad: 285,
        name: 'Jordan',
        phone: '(780) 710-1503',
        exp: nowUnix + 3600,
      },
      SECRET,
    );
    const verified = await verifySignedAdminToken(tokenWithExp, SECRET, nowUnix);
    expect(verified).toEqual({
      valid: true,
      payload: {
        action: 'confirm_price',
        leadId: 'LU-100',
        amountCad: 285,
        name: 'Jordan',
        phone: '(780) 710-1503',
        exp: nowUnix + 3600,
      },
    });

    const defaultTtlUrl = await buildSignedAdminUrl(
      'https://levelupcleaning.ca/',
      { action: 'mark_paid', leadId: 'LU-200', amountCad: 310, service: 'move_out' },
      SECRET,
    );
    expect(defaultTtlUrl).toContain('https://levelupcleaning.ca/api/admin-action?token=');
    const parsedToken = new URL(defaultTtlUrl).searchParams.get('token')!;
    const verifiedDefault = await verifySignedAdminToken(parsedToken, SECRET);
    expect(verifiedDefault.valid).toBe(true);

    const fallbackOriginUrl = await buildSignedAdminUrl(
      '',
      { action: 'mark_paid', leadId: 'LU-201', amountCad: 150 },
      SECRET,
    );
    expect(fallbackOriginUrl.startsWith('https://levelupcleaning.ca/api/admin-action?token=')).toBe(
      true,
    );

    expect(await verifySignedAdminToken(tokenWithExp, '')).toEqual({
      valid: false,
      error: 'Signing secret is not configured.',
    });
    expect(await verifySignedAdminToken('no-dot-token', SECRET)).toEqual({
      valid: false,
      error: 'Malformed admin action token.',
    });
    expect(await verifySignedAdminToken('a.b.c', SECRET)).toEqual({
      valid: false,
      error: 'Malformed admin action token.',
    });
    expect(await verifySignedAdminToken('.sig', SECRET)).toEqual({
      valid: false,
      error: 'Malformed admin action token.',
    });

    const [seg, sig] = tokenWithExp.split('.');
    const tamperedSig = `${sig.slice(0, -1)}${sig.endsWith('A') ? 'B' : 'A'}`;
    expect(await verifySignedAdminToken(`${seg}.${tamperedSig}`, SECRET, nowUnix)).toEqual({
      valid: false,
      error: 'Invalid admin action signature.',
    });

    expect(await verifySignedAdminToken(tokenWithExp, SECRET, nowUnix + 7200)).toEqual({
      valid: false,
      error: 'Admin action link has expired.',
    });

    const corruptedPayloadSeg = 'bm90LWpzb24';
    const corruptedToken = `${corruptedPayloadSeg}.${await signSegment(corruptedPayloadSeg, SECRET)}`;
    expect(await verifySignedAdminToken(corruptedToken, SECRET, nowUnix)).toEqual({
      valid: false,
      error: 'Corrupted admin action payload.',
    });

    const arraySeg = encodeBase64UrlJson(['not', 'object']);
    expect(
      await verifySignedAdminToken(`${arraySeg}.${await signSegment(arraySeg, SECRET)}`, SECRET, nowUnix),
    ).toEqual({
      valid: false,
      error: 'Invalid admin action payload object.',
    });

    const badActionSeg = encodeBase64UrlJson({ action: 'delete_all', leadId: 'LU-1', exp: nowUnix + 60 });
    expect(
      await verifySignedAdminToken(
        `${badActionSeg}.${await signSegment(badActionSeg, SECRET)}`,
        SECRET,
        nowUnix,
      ),
    ).toEqual({
      valid: false,
      error: 'Unsupported admin action type.',
    });

    const missingLeadSeg = encodeBase64UrlJson({ action: 'mark_paid', leadId: '  ', exp: nowUnix + 60 });
    expect(
      await verifySignedAdminToken(
        `${missingLeadSeg}.${await signSegment(missingLeadSeg, SECRET)}`,
        SECRET,
        nowUnix,
      ),
    ).toEqual({
      valid: false,
      error: 'Missing lead identifier in admin token.',
    });

    const missingExpSeg = encodeBase64UrlJson({ action: 'mark_paid', leadId: 'LU-1' });
    expect(
      await verifySignedAdminToken(
        `${missingExpSeg}.${await signSegment(missingExpSeg, SECRET)}`,
        SECRET,
        nowUnix,
      ),
    ).toEqual({
      valid: false,
      error: 'Admin action link has expired.',
    });
  });
});

describe('lead-ledger.ts — Lead persistence, Google Sheets webhook, and Resend email', () => {
  const sampleRecord: LeadLedgerRecord = {
    leadId: 'LU-LEDGER1',
    createdAt: '2026-11-28T18:00:00.000Z',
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

  it('saves lead records across Upstash, Blob, KV, and gracefully returns false when unconfigured or failing', async () => {
    expect(await saveLeadRecord(sampleRecord)).toBe(false);

    const upstashOk = vi.fn(async () => new Response('{"result":"OK"}', { status: 200 }));
    expect(
      await saveLeadRecord(
        sampleRecord,
        { UPSTASH_REDIS_REST_URL: 'https://redis.example/', UPSTASH_REDIS_REST_TOKEN: 'tok' },
        upstashOk as unknown as typeof fetch,
      ),
    ).toBe(true);
    expect(upstashOk).toHaveBeenCalledTimes(2);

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

    const blobOk = vi.fn(async () => new Response('{}', { status: 200 }));
    expect(
      await saveLeadRecord(
        sampleRecord,
        { BLOB_READ_WRITE_TOKEN: 'blob_tok' },
        blobOk as unknown as typeof fetch,
      ),
    ).toBe(true);

    const blobThrow = vi.fn(async () => {
      throw new Error('blob err');
    });
    expect(
      await saveLeadRecord(
        sampleRecord,
        { BLOB_READ_WRITE_TOKEN: 'blob_tok' },
        blobThrow as unknown as typeof fetch,
      ),
    ).toBe(false);

    const kvPut = vi.fn(async () => {});
    expect(
      await saveLeadRecord(sampleRecord, { LEVELUP_KV: { get: vi.fn(), put: kvPut } }),
    ).toBe(true);
    expect(kvPut).toHaveBeenCalledWith('lead:LU-LEDGER1', expect.any(String));

    expect(
      await saveLeadRecord(sampleRecord, {
        LEVELUP_KV: {
          get: vi.fn(),
          put: vi.fn(async () => {
            throw new Error('kv fail');
          }),
        },
      }),
    ).toBe(false);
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
