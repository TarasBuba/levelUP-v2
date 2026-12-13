import { describe, expect, it, vi } from 'vitest';
import {
  buildCapiEventPayload,
  dispatchMetaCapiEvent,
  normalizePhoneDigits,
  sha256Hex,
} from '../src/lib/capi';
import {
  escapeTelegramHtml,
  formatTelegramLeadMessage,
  matchesPhotoMagicBytes,
  parseTelegramChatIds,
  parseTelegramTopicId,
  processLeadSubmission,
  resolveHttpsOrigin,
  validateLeadPayload,
} from '../src/lib/lead-pipeline';
import { lookupPostalCode } from '../src/lib/postal';
import { calculateQuote } from '../src/lib/pricing';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return globalThis.btoa(binary);
}

const VALID_JPEG_B64 = bytesToBase64(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]));
const VALID_PNG_B64 = bytesToBase64(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
const VALID_WEBP_B64 = bytesToBase64(
  new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]),
);

describe('capi.ts — Meta Conversions API hashing, normalization, and dispatch', () => {
  it('computes SHA-256 hex digests and normalizes North American phone numbers', async () => {
    const digest = await sha256Hex('ca');
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(await sha256Hex(null as unknown as string)).toBe(await sha256Hex(''));

    expect(normalizePhoneDigits('(780) 710-1503')).toBe('17807101503');
    expect(normalizePhoneDigits('+1 780-710-1503')).toBe('17807101503');
    expect(normalizePhoneDigits('001-780-710-1503')).toBe('17807101503');
    expect(normalizePhoneDigits('007807101503')).toBe('17807101503');
    expect(normalizePhoneDigits('7101503')).toBe('7101503');
    expect(normalizePhoneDigits('---')).toBe('');
    expect(normalizePhoneDigits(null as unknown as string)).toBe('');
  });

  it('builds Lead, Purchase, and ViewContent CAPI payloads with hashed PII and fbp/fbc', async () => {
    const leadPayload = await buildCapiEventPayload({
      eventName: 'Lead',
      eventId: 'evt-123',
      eventTime: 1764000000.9,
      eventSourceUrl: 'https://levelupcleaning.ca/lp/move-out',
      value: 310.456,
      contentName: 'Move-Out Quote',
      contentCategory: 'move_out',
      phone: '(780) 710-1503',
      email: '  Client@Example.CA ',
      postalCode: 'T6W 1A2',
      fbp: 'fb.1.111.222',
      fbclid: 'IwAR_test_click',
      clientIpAddress: '203.0.113.10',
      clientUserAgent: 'Mozilla/5.0 Test',
      externalId: 'LU-999',
      testEventCode: 'TEST1234',
    });

    expect(leadPayload.test_event_code).toBe('TEST1234');
    const item = leadPayload.data[0];
    expect(item.event_name).toBe('Lead');
    expect(item.event_time).toBe(1764000000);
    expect(item.event_id).toBe('evt-123');
    expect(item.action_source).toBe('website');
    expect(item.event_source_url).toBe('https://levelupcleaning.ca/lp/move-out');
    expect(item.custom_data).toEqual({
      currency: 'CAD',
      value: 310.46,
      content_name: 'Move-Out Quote',
      content_category: 'move_out',
    });
    expect(item.user_data.ph).toEqual([await sha256Hex('17807101503')]);
    expect(item.user_data.em).toEqual([await sha256Hex('client@example.ca')]);
    expect(item.user_data.zp).toEqual([await sha256Hex('t6w')]);
    expect(item.user_data.external_id).toEqual([await sha256Hex('lu-999')]);
    expect(item.user_data.fbp).toBe('fb.1.111.222');
    expect(item.user_data.fbc).toBe('fb.1.1764000000000.IwAR_test_click');
    expect(item.user_data.client_ip_address).toBe('203.0.113.10');
    expect(item.user_data.client_user_agent).toBe('Mozilla/5.0 Test');

    const purchasePayload = await buildCapiEventPayload({
      eventName: 'Purchase',
      value: -50,
      phone: '---',
      email: '   ',
      postalCode: ' - ',
      fbc: 'fb.1.999.explicit',
    });
    expect(purchasePayload.data[0].action_source).toBe('system_generated');
    expect(purchasePayload.data[0].custom_data.value).toBe(0);
    expect(purchasePayload.data[0].user_data.ph).toBeUndefined();
    expect(purchasePayload.data[0].user_data.em).toBeUndefined();
    expect(purchasePayload.data[0].user_data.zp).toBeUndefined();
    expect(purchasePayload.data[0].user_data.fbc).toBe('fb.1.999.explicit');
    expect(purchasePayload.data[0].event_id.length).toBeGreaterThan(8);
  });

  it('dispatches Meta CAPI events and handles missing credentials, HTTP errors, and network failures', async () => {
    const sample = await buildCapiEventPayload({ eventName: 'ViewContent', value: 210 });

    expect(await dispatchMetaCapiEvent(sample)).toEqual({
      dispatched: false,
      reason: 'missing_credentials',
    });
    expect(await dispatchMetaCapiEvent(sample, { META_PIXEL_ID: '123' })).toEqual({
      dispatched: false,
      reason: 'missing_credentials',
    });

    const okFetch = vi.fn(async () => new Response('{"events_received":1}', { status: 200 }));
    const okRes = await dispatchMetaCapiEvent(
      sample,
      { META_PIXEL_ID: 'px123', META_CAPI_TOKEN: 'tok456', META_TEST_EVENT_CODE: 'ENVTEST' },
      okFetch as unknown as typeof fetch,
    );
    expect(okRes).toEqual({ dispatched: true, status: 200 });
    expect(okFetch).toHaveBeenCalledTimes(1);
    const [, reqInit] = okFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(reqInit.body)).test_event_code).toBe('ENVTEST');

    const badHttpFetch = vi.fn(async () => new Response('Bad Request', { status: 400 }));
    const httpErr = await dispatchMetaCapiEvent(
      { ...sample, test_event_code: 'KEEP_ME' },
      { META_PIXEL_ID: 'px123', META_CAPI_TOKEN: 'tok456', META_TEST_EVENT_CODE: 'ENVTEST' },
      badHttpFetch as unknown as typeof fetch,
    );
    expect(httpErr).toEqual({ dispatched: false, status: 400, reason: 'http_error' });

    const throwingFetch = vi.fn(async () => {
      throw new Error('DNS failure');
    });
    const netErr = await dispatchMetaCapiEvent(
      sample,
      { META_PIXEL_ID: 'px123', META_CAPI_TOKEN: 'tok456' },
      throwingFetch as unknown as typeof fetch,
    );
    expect(netErr).toEqual({ dispatched: false, reason: 'network_error' });
  });
});

describe('lead-pipeline.ts — Anti-bot timing, magic-byte photo validation, Telegram group/topic dispatch, and CAPI Lead', () => {
  const validBase = {
    name: 'Olena Kovalenko',
    phone: '(780) 710-1503',
    email: 'olena@example.ca',
    postalCode: 't6w 1a2',
    preferredDate: '2026-12-05',
    hasPets: true,
    notes: 'Lockbox #1234 & <Calacatta> "quartz"',
    caslSmsConsent: true,
    honeypot: '',
    quoteInput: {
      mode: 'flat_rate',
      service: 'move_out',
      bedrooms: 2,
      bathrooms: 2,
      frequency: 'one_time',
      addons: ['inside_oven', 'interior_windows', 'inside_oven', 'unknown_addon'],
      promoQuery: '50',
    },
    attribution: {
      fbclid: 'fb_click_1',
      utmSource: 'instagram',
      utmMedium: 'paid_social',
      utmCampaign: 'yeg_moveout_nov2026',
      landingPath: '/lp/move-out',
      eventId: 'dedup-evt-1',
    },
  };

  it('escapes HTML, parses chat/topic IDs, validates magic bytes, and allows only allowlisted origins', () => {
    expect(escapeTelegramHtml(`<script>alert("x" & 'y')</script>`)).toBe(
      '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;',
    );
    expect(escapeTelegramHtml(null as unknown as string)).toBe('');

    expect(parseTelegramChatIds('')).toEqual([]);
    expect(parseTelegramChatIds('-1001234567890')).toEqual(['-1001234567890']);
    expect(parseTelegramChatIds(' -100111 , 222333 , ')).toEqual(['-100111', '222333']);

    expect(parseTelegramTopicId('42')).toBe(42);
    expect(parseTelegramTopicId(19)).toBe(19);
    expect(parseTelegramTopicId(0)).toBeUndefined();
    expect(parseTelegramTopicId(-5)).toBeUndefined();
    expect(parseTelegramTopicId('abc')).toBeUndefined();
    expect(parseTelegramTopicId('')).toBeUndefined();

    expect(matchesPhotoMagicBytes(new Uint8Array([0xff, 0xd8, 0xff]), 'image/jpeg')).toBe(true);
    expect(matchesPhotoMagicBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), 'image/png')).toBe(true);
    expect(
      matchesPhotoMagicBytes(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]),
        'image/webp',
      ),
    ).toBe(true);
    expect(matchesPhotoMagicBytes(new Uint8Array([0x00, 0x01, 0x02]), 'image/gif')).toBe(false);

    expect(resolveHttpsOrigin('https://evil.example/steal')).toBe('https://levelupcleaning.ca');
    expect(resolveHttpsOrigin('https://preview-1.levelup.pages.dev/pricing')).toBe(
      'https://preview-1.levelup.pages.dev',
    );
    expect(
      resolveHttpsOrigin('https://evil.example', { PUBLIC_SITE_ORIGIN: 'https://custom.example.ca' }),
    ).toBe('https://custom.example.ca');
  });

  it('enforces invisible timing check, honeypot, magic-byte photo check, and all validation branches', () => {
    const fixedNow = 1_800_000_000_000;

    expect(validateLeadPayload(null, fixedNow).valid).toBe(false);
    expect(validateLeadPayload([], fixedNow).valid).toBe(false);
    expect(validateLeadPayload('str', fixedNow).valid).toBe(false);

    expect(validateLeadPayload({ ...validBase, honeypot: 'https://spam.example' }, fixedNow)).toEqual({
      valid: false,
      error: 'Automated submission rejected.',
    });

    expect(validateLeadPayload({ ...validBase, formStartedAtMs: 'bad' }, fixedNow)).toEqual({
      valid: false,
      error: 'Invalid form timing metadata.',
    });
    expect(validateLeadPayload({ ...validBase, formStartedAtMs: fixedNow - 500 }, fixedNow)).toEqual({
      valid: false,
      error: 'Automated submission rejected.',
    });
    expect(validateLeadPayload({ ...validBase, formStartedAtMs: fixedNow + 70_000 }, fixedNow)).toEqual({
      valid: false,
      error: 'Automated submission rejected.',
    });
    const timingOk = validateLeadPayload({ ...validBase, formStartedAtMs: fixedNow - 4000 }, fixedNow);
    expect(timingOk.valid).toBe(true);
    if (timingOk.valid) {
      expect(timingOk.data.formStartedAtMs).toBe(fixedNow - 4000);
    }

    expect(validateLeadPayload({ ...validBase, leadType: 'invalid_type' })).toEqual({
      valid: false,
      error: 'Unsupported lead type.',
    });

    expect(validateLeadPayload({ ...validBase, name: '   ' })).toEqual({
      valid: false,
      error: 'Full name is required.',
    });

    expect(validateLeadPayload({ ...validBase, phone: 7807101503 })).toEqual({
      valid: false,
      error: 'Phone number is required.',
    });
    expect(validateLeadPayload({ ...validBase, phone: '780-1234' })).toEqual({
      valid: false,
      error: 'Phone number must contain 10 to 15 digits.',
    });
    expect(validateLeadPayload({ ...validBase, phone: '12345678901234567' })).toEqual({
      valid: false,
      error: 'Phone number must contain 10 to 15 digits.',
    });

    expect(validateLeadPayload({ ...validBase, email: 12345 })).toEqual({
      valid: false,
      error: 'Invalid email address.',
    });
    expect(validateLeadPayload({ ...validBase, email: 'not-an-email' })).toEqual({
      valid: false,
      error: 'Please provide a valid email address.',
    });

    expect(validateLeadPayload({ ...validBase, postalCode: '' })).toMatchObject({
      valid: true,
      data: { postalCode: 'T5J' },
    });
    expect(validateLeadPayload({ ...validBase, postalCode: 'T2P 1J9' }).valid).toBe(false);

    expect(
      validateLeadPayload({
        leadType: 'b2b_partner',
        name: 'Alex',
        phone: '7807101503',
        postalCode: 'T2P 1J9',
        caslSmsConsent: true,
        b2bDetails: { companyOrRole: 'realtor', propertiesCount: 2 },
      }).valid,
    ).toBe(false);

    expect(validateLeadPayload({ ...validBase, caslSmsConsent: false })).toEqual({
      valid: false,
      error: 'Explicit CASL SMS consent is required before submitting your quote request.',
    });

    expect(
      validateLeadPayload({
        leadType: 'b2b_partner',
        name: 'Alex',
        phone: '7807101503',
        caslSmsConsent: true,
      }),
    ).toEqual({
      valid: false,
      error: 'B2B partner details are required.',
    });
    expect(
      validateLeadPayload({
        leadType: 'b2b_partner',
        name: 'Alex',
        phone: '7807101503',
        caslSmsConsent: true,
        b2bDetails: { companyOrRole: 'broker', propertiesCount: 2 },
      }),
    ).toEqual({
      valid: false,
      error: 'Please select a valid B2B partner role.',
    });
    expect(
      validateLeadPayload({
        leadType: 'b2b_partner',
        name: 'Alex',
        phone: '7807101503',
        caslSmsConsent: true,
        b2bDetails: { companyOrRole: 'realtor', propertiesCount: 0 },
      }),
    ).toEqual({
      valid: false,
      error: 'Please provide at least 1 managed property or unit.',
    });

    expect(
      validateLeadPayload({
        leadType: 'gift_certificate',
        name: 'Buyer',
        phone: '7807101503',
        caslSmsConsent: true,
      }),
    ).toEqual({
      valid: false,
      error: 'Gift certificate details are required.',
    });
    expect(
      validateLeadPayload({
        leadType: 'gift_certificate',
        name: 'Buyer',
        phone: '7807101503',
        caslSmsConsent: true,
        giftDetails: { amountCad: 25, recipientName: 'Sarah' },
      }),
    ).toEqual({
      valid: false,
      error: 'Gift certificate amount must be between $50 and $5,000 CAD.',
    });
    expect(
      validateLeadPayload({
        leadType: 'gift_certificate',
        name: 'Buyer',
        phone: '7807101503',
        caslSmsConsent: true,
        giftDetails: { amountCad: 250, recipientName: '   ' },
      }),
    ).toEqual({
      valid: false,
      error: 'Gift recipient name is required.',
    });

    expect(validateLeadPayload({ ...validBase, quoteInput: null })).toEqual({
      valid: false,
      error: 'Quote configuration is required.',
    });
    expect(
      validateLeadPayload({ ...validBase, quoteInput: { mode: 'magic', service: 'move_out' } }),
    ).toEqual({
      valid: false,
      error: 'Quote mode must be flat_rate or hourly.',
    });
    expect(
      validateLeadPayload({ ...validBase, quoteInput: { mode: 'flat_rate', service: 'duct_clean' } }),
    ).toEqual({
      valid: false,
      error: 'Unsupported cleaning service selected.',
    });
    expect(
      validateLeadPayload({
        ...validBase,
        quoteInput: { mode: 'flat_rate', service: 'regular', addons: 'inside_oven' },
      }),
    ).toEqual({
      valid: false,
      error: 'Add-ons list must be an array.',
    });

    expect(validateLeadPayload({ ...validBase, snapPhotos: 'bad' })).toEqual({
      valid: false,
      error: 'Snap & Lock photos must be provided as an array.',
    });
    const validPhoto = { filename: 'kitchen.jpg', mimeType: 'image/jpeg', base64Data: VALID_JPEG_B64 };
    expect(
      validateLeadPayload({ ...validBase, snapPhotos: [validPhoto, validPhoto, validPhoto] }),
    ).toEqual({
      valid: false,
      error: 'Maximum 2 Snap & Lock photos are allowed.',
    });
    expect(validateLeadPayload({ ...validBase, snapPhotos: [null] })).toEqual({
      valid: false,
      error: 'Invalid photo attachment object.',
    });
    expect(
      validateLeadPayload({
        ...validBase,
        snapPhotos: [{ ...validPhoto, mimeType: 'image/svg+xml' }],
      }),
    ).toEqual({
      valid: false,
      error: 'Snap & Lock photos must be image/jpeg, image/png, or image/webp.',
    });
    expect(
      validateLeadPayload({ ...validBase, snapPhotos: [{ ...validPhoto, base64Data: '   ' }] }),
    ).toEqual({
      valid: false,
      error: 'Each Snap & Lock photo must be non-empty and at most 2 MB.',
    });
    expect(
      validateLeadPayload({
        ...validBase,
        snapPhotos: [{ ...validPhoto, base64Data: 'A'.repeat(2_800_001) }],
      }),
    ).toEqual({
      valid: false,
      error: 'Each Snap & Lock photo must be non-empty and at most 2 MB.',
    });
    expect(
      validateLeadPayload({
        ...validBase,
        snapPhotos: [{ ...validPhoto, base64Data: '!!!not-base64!!!' }],
      }),
    ).toEqual({
      valid: false,
      error: 'Snap & Lock photo contains invalid base64 image data.',
    });
    expect(
      validateLeadPayload({
        ...validBase,
        snapPhotos: [{ ...validPhoto, base64Data: VALID_PNG_B64 }],
      }),
    ).toEqual({
      valid: false,
      error: 'Snap & Lock photo binary signature does not match declared image type.',
    });

    const oversizedBinary = new Uint8Array(2_000_001);
    oversizedBinary[0] = 0xff;
    oversizedBinary[1] = 0xd8;
    oversizedBinary[2] = 0xff;
    const oversizedB64 = Buffer.from(oversizedBinary).toString('base64');
    expect(
      validateLeadPayload({
        ...validBase,
        snapPhotos: [{ filename: 'huge.jpg', mimeType: 'image/jpeg', base64Data: oversizedB64 }],
      }),
    ).toEqual({
      valid: false,
      error: 'Each Snap & Lock photo must be non-empty and at most 2 MB.',
    });
  });

  it('formats Telegram HTML cards for residential, hourly, B2B partner roles, and gift orders', () => {
    const validated = validateLeadPayload({
      ...validBase,
      snapPhotos: [{ filename: '', mimeType: 'image/webp', base64Data: VALID_WEBP_B64 }],
    });
    expect(validated.valid).toBe(true);
    if (!validated.valid) return;
    expect(validated.data.snapPhotos?.[0].filename).toBe('snap-photo-1.jpg');

    const postal = lookupPostalCode(validated.data.postalCode);
    const quote = calculateQuote({
      ...validated.data.quoteInput,
      service: 'regular',
      frequency: 'weekly',
    });
    const html = formatTelegramLeadMessage('LU-TEST01', validated.data, quote, postal);
    expect(html).toContain('#LU-TEST01');
    expect(html).toContain('&lt;Calacatta&gt; &quot;quartz&quot;');
    expect(html).toContain('Preferred Timing:</b> 2026-12-05');
    expect(html).toContain('Recurring Savings (15%)');
    expect(html).toContain('Snap &amp; Lock Photos:');
    expect(html).toContain('path=/lp/move-out | src=instagram | cmp=yeg_moveout_nov2026');

    const minValidated = validateLeadPayload({
      name: 'Sam',
      phone: '7807101503',
      postalCode: 'T5K',
      caslSmsConsent: true,
      quoteInput: { mode: 'hourly', service: 'hourly', hours: 4, cleaners: 2 },
      attribution: {},
    });
    expect(minValidated.valid).toBe(true);
    if (!minValidated.valid) return;
    const hourlyQuote = calculateQuote(minValidated.data.quoteInput);
    const hourlyHtml = formatTelegramLeadMessage(
      'LU-HRLY',
      minValidated.data,
      hourlyQuote,
      lookupPostalCode('T5K'),
    );
    expect(hourlyHtml).toContain('8 cleaner-hours @ $48/hr');
    expect(hourlyHtml).toContain('Add-Ons:</b> None');

    for (const [role, expectedLabel] of [
      ['realtor', 'Realtor / Listing Agent'],
      ['property_manager', 'Property Manager'],
      ['airbnb_host', 'Airbnb / Short-Term Rental Host'],
      ['developer', 'Builder / Developer'],
    ] as const) {
      const b2bValid = validateLeadPayload({
        leadType: 'b2b_partner',
        name: 'Alex Chen',
        phone: '7807101503',
        email: 'alex@brokerage.ca',
        postalCode: 'T5J',
        notes: '3 downtown suites',
        caslSmsConsent: true,
        b2bDetails: {
          companyOrRole: role,
          propertiesCount: 4,
          preferredTurnoverWindow: '11am–3pm',
          monthlyFrequency: 'Weekly',
        },
        attribution: {
          landingPath: '/airbnb-cleaning-edmonton',
          utmSource: 'linkedin',
          utmCampaign: 'yeg_b2b',
        },
      });
      expect(b2bValid.valid).toBe(true);
      if (!b2bValid.valid) return;
      const b2bMsg = formatTelegramLeadMessage(
        'LU-B2B',
        b2bValid.data,
        calculateQuote(b2bValid.data.quoteInput),
        lookupPostalCode('T5J'),
      );
      expect(b2bMsg).toContain('VIP B2B PARTNER LEAD');
      expect(b2bMsg).toContain(expectedLabel);
      expect(b2bMsg).toContain('alex@brokerage.ca');
      expect(b2bMsg).toContain('3 downtown suites');
      expect(b2bMsg).toContain('src=linkedin');
    }

    const giftValid = validateLeadPayload({
      leadType: 'gift_certificate',
      name: 'Taylor',
      phone: '7807101503',
      email: 'taylor@example.ca',
      notes: 'Deliver by Friday',
      caslSmsConsent: true,
      giftDetails: {
        amountCad: 350,
        recipientName: 'Sarah & Mark',
        personalMessage: 'Happy Holidays!',
        deliveryMethod: 'invalid_falls_back_to_email',
      },
      attribution: {
        landingPath: '/gift-a-clean',
        utmSource: 'google',
        utmCampaign: 'holiday_gift',
      },
    });
    expect(giftValid.valid).toBe(true);
    if (!giftValid.valid) return;
    expect(giftValid.data.giftDetails?.deliveryMethod).toBe('email');
    const giftMsg = formatTelegramLeadMessage(
      'LU-GIFT',
      giftValid.data,
      calculateQuote(giftValid.data.quoteInput),
      lookupPostalCode('T5J'),
    );
    expect(giftMsg).toContain('GIFT CERTIFICATE ORDER');
    expect(giftMsg).toContain('$350 CAD');
    expect(giftMsg).toContain('Sarah &amp; Mark');
    expect(giftMsg).toContain('Happy Holidays!');
    expect(giftMsg).toContain('Deliver by Friday');
    expect(giftMsg).toContain('src=google');
  });

  it('saves lead record BEFORE dispatching Telegram group/topic alerts with zero payment buttons and sanitized CAPI origin', async () => {
    const invalidRes = await processLeadSubmission(
      { name: '' },
      { TELEGRAM_BOT_TOKEN: 'bot-tok', TELEGRAM_CHAT_ID: '-100123' },
    );
    expect(invalidRes.ok).toBe(false);
    expect(invalidRes.mode).toBe('live');

    const demoFetch = vi.fn();
    const demoRes = await processLeadSubmission(validBase, undefined, {
      fetchImpl: demoFetch as unknown as typeof fetch,
    });
    expect(demoRes.ok).toBe(true);
    expect(demoRes.mode).toBe('demo');
    expect(demoRes.telegramDispatched).toBe(false);
    expect(demoRes.capiDispatched).toBe(false);
    expect(demoRes.adminEmailSent).toBe(false);
    expect(demoRes.formProviderDispatched).toBe(false);
    expect(demoRes.finalPreTaxCad).toBe(344);
    expect(demoFetch).not.toHaveBeenCalled();

    const noChatIdRes = await processLeadSubmission(
      validBase,
      { TELEGRAM_BOT_TOKEN: 'bot-tok-only', TELEGRAM_CHAT_ID: '' },
      { fetchImpl: demoFetch as unknown as typeof fetch },
    );
    expect(noChatIdRes.ok).toBe(true);
    expect(noChatIdRes.mode).toBe('demo');
    expect(noChatIdRes.telegramDispatched).toBe(false);
    expect(demoFetch).not.toHaveBeenCalled();

    const giftRes = await processLeadSubmission(
      {
        leadType: 'gift_certificate',
        name: 'Morgan',
        phone: '7807101503',
        caslSmsConsent: true,
        giftDetails: {
          amountCad: 250,
          recipientName: 'Chris',
          deliveryMethod: 'printable_pdf',
        },
      },
      undefined,
      { fetchImpl: demoFetch as unknown as typeof fetch },
    );
    expect(giftRes.ok).toBe(true);
    expect(giftRes.finalPreTaxCad).toBe(250);

    const executionOrder: string[] = [];
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const liveFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      if (u.endsWith('/sendMessage')) {
        executionOrder.push('telegram_message');
      } else if (u.endsWith('/sendPhoto')) {
        executionOrder.push('telegram_photo');
      }
      calls.push({ url: u, init });
      return new Response('{"ok":true}', { status: 200 });
    });

    const kvPut = vi.fn(async (key: string) => {
      if (key.startsWith('levelup_lead:')) {
        executionOrder.push('kv_save');
      }
    });

    const liveRes = await processLeadSubmission(
      {
        ...validBase,
        preferredDate: 'Friday morning',
        attribution: { landingPath: 'lp/move-out' },
        snapPhotos: [
          {
            filename: 'oven.jpg',
            mimeType: 'image/jpeg',
            base64Data: `data:image/jpeg;base64,${VALID_JPEG_B64}`,
          },
        ],
      },
      {
        TELEGRAM_BOT_TOKEN: '123456:TEST_TOKEN',
        TELEGRAM_CHAT_ID: '-100999888777, 11223344',
        TELEGRAM_TOPIC_ID: '42',
        META_PIXEL_ID: 'px999',
        META_CAPI_TOKEN: 'capi_tok',
        GOOGLE_SHEETS_WEBHOOK_URL: 'https://script.google.com/macros/s/demo/exec',
        RESEND_API_KEY: 're_test_key',
        LEVELUP_KV: {
          get: vi.fn(async () => null),
          put: kvPut,
        },
      },
      {
        clientIpAddress: '198.51.100.5',
        clientUserAgent: 'PlaywrightTest/1.0',
        eventSourceUrl: 'https://evil-spoofed.example/phish',
        fetchImpl: liveFetch as unknown as typeof fetch,
      },
    );

    expect(liveRes.ok).toBe(true);
    expect(liveRes.mode).toBe('live');
    expect(liveRes.ledgerSaved).toBe(true);
    expect(liveRes.sheetsDispatched).toBe(true);
    expect(liveRes.confirmationEmailSent).toBe(true);
    expect(liveRes.adminEmailSent).toBe(true);
    expect(liveRes.formProviderDispatched).toBe(false);
    expect(liveRes.telegramDispatched).toBe(true);
    expect(liveRes.capiDispatched).toBe(true);

    expect(executionOrder[0]).toBe('kv_save');
    expect(executionOrder.indexOf('kv_save')).toBeLessThan(executionOrder.indexOf('telegram_message'));

    const msgCalls = calls.filter((c) => c.url.endsWith('/sendMessage'));
    const photoCalls = calls.filter((c) => c.url.endsWith('/sendPhoto'));
    const capiCalls = calls.filter((c) => c.url.includes('graph.facebook.com'));
    expect(msgCalls).toHaveLength(2);
    expect(photoCalls).toHaveLength(2);
    expect(capiCalls).toHaveLength(1);

    const parsedMsg0 = JSON.parse(String(msgCalls[0].init?.body));
    const parsedMsg1 = JSON.parse(String(msgCalls[1].init?.body));
    expect([parsedMsg0.chat_id, parsedMsg1.chat_id]).toEqual(['-100999888777', '11223344']);
    expect(parsedMsg0.message_thread_id).toBe(42);
    expect(parsedMsg0.reply_markup).toBeUndefined();

    const photoForm = photoCalls[0].init?.body as FormData;
    expect(photoForm.get('message_thread_id')).toBe('42');

    const capiBody = JSON.parse(String(capiCalls[0].init?.body));
    expect(capiBody.data[0].event_name).toBe('Lead');
    expect(capiBody.data[0].event_source_url).toBe('https://levelupcleaning.ca/lp/move-out');

    let msgAttempt = 0;
    const flakyFetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.endsWith('/sendMessage')) {
        msgAttempt += 1;
        if (msgAttempt === 1) throw new Error('Timeout on first chat');
        return new Response('{"ok":true}', { status: 200 });
      }
      if (u.endsWith('/sendPhoto')) {
        throw new Error('Photo upload timeout');
      }
      return new Response('{"events_received":1}', { status: 200 });
    });

    const recovered = await processLeadSubmission(
      {
        ...validBase,
        attribution: undefined,
        snapPhotos: [{ filename: 'bath.png', mimeType: 'image/png', base64Data: VALID_PNG_B64 }],
      },
      {
        TELEGRAM_BOT_TOKEN: '123456:TEST_TOKEN',
        TELEGRAM_CHAT_ID: '-100111, -100222',
      },
      {
        eventSourceUrl: 'http://localhost:4321/pricing',
        fetchImpl: flakyFetch as unknown as typeof fetch,
      },
    );
    expect(recovered.ok).toBe(true);
    expect(recovered.telegramDispatched).toBe(true);

    const badOriginFetch = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
    const badOriginRes = await processLeadSubmission(
      { ...validBase, attribution: undefined },
      { TELEGRAM_BOT_TOKEN: '123456:TEST_TOKEN', TELEGRAM_CHAT_ID: '-100333' },
      { eventSourceUrl: 'not-a-valid-url', fetchImpl: badOriginFetch as unknown as typeof fetch },
    );
    expect(badOriginRes.ok).toBe(true);
  });

  it('enables live mode for email, Web3Forms, Formspree, and Sheets channels without Telegram', async () => {
    const channelCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const channelFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      channelCalls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return new Response('{"ok":true}', { status: 200 });
    });

    const resendOnlyRes = await processLeadSubmission(
      { ...validBase, email: undefined },
      { RESEND_API_KEY: 're_live_only' },
      { fetchImpl: channelFetch as unknown as typeof fetch },
    );
    expect(resendOnlyRes.ok).toBe(true);
    expect(resendOnlyRes.mode).toBe('live');
    expect(resendOnlyRes.telegramDispatched).toBe(false);
    expect(resendOnlyRes.capiDispatched).toBe(false);
    expect(resendOnlyRes.confirmationEmailSent).toBe(false);
    expect(resendOnlyRes.adminEmailSent).toBe(true);
    expect(channelCalls).toHaveLength(1);
    expect(channelCalls[0].body.to).toEqual(['hello@levelupcleaning.ca']);

    const web3Res = await processLeadSubmission(
      validBase,
      { WEB3FORMS_ACCESS_KEY: 'w3f_only' },
      { fetchImpl: channelFetch as unknown as typeof fetch },
    );
    expect(web3Res.mode).toBe('live');
    expect(web3Res.formProviderDispatched).toBe(true);

    const formspreeRes = await processLeadSubmission(
      validBase,
      { FORMSPREE_ENDPOINT: 'https://formspree.io/f/live' },
      { fetchImpl: channelFetch as unknown as typeof fetch },
    );
    expect(formspreeRes.mode).toBe('live');
    expect(formspreeRes.formProviderDispatched).toBe(true);

    const sheetsRes = await processLeadSubmission(
      validBase,
      { GOOGLE_SHEETS_WEBHOOK_URL: 'https://script.google.com/macros/s/live/exec' },
      { fetchImpl: channelFetch as unknown as typeof fetch },
    );
    expect(sheetsRes.mode).toBe('live');
    expect(sheetsRes.sheetsDispatched).toBe(true);
  });
});
