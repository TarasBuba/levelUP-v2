import { onRequestOptions, onRequestPost } from '../functions/api/lead';

export const config = { runtime: 'edge' };

export default async function handler(request: Request): Promise<Response> {
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return onRequestOptions({
      request,
      env: {
        PUBLIC_SITE_ORIGIN: process.env.PUBLIC_SITE_ORIGIN,
      },
    });
  }

  if (method === 'POST') {
    return onRequestPost({
      request,
      env: {
        TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
        TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID,
        TELEGRAM_TOPIC_ID: process.env.TELEGRAM_TOPIC_ID,
        TELEGRAM_WEBHOOK_SECRET: process.env.TELEGRAM_WEBHOOK_SECRET,
        META_PIXEL_ID: process.env.META_PIXEL_ID,
        META_CAPI_TOKEN: process.env.META_CAPI_TOKEN,
        META_TEST_EVENT_CODE: process.env.META_TEST_EVENT_CODE,
        UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
        UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
        GOOGLE_SHEETS_WEBHOOK_URL: process.env.GOOGLE_SHEETS_WEBHOOK_URL,
        RESEND_API_KEY: process.env.RESEND_API_KEY,
        RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL,
        LEAD_NOTIFY_EMAIL: process.env.LEAD_NOTIFY_EMAIL,
        WEB3FORMS_ACCESS_KEY: process.env.WEB3FORMS_ACCESS_KEY,
        FORMSPREE_ENDPOINT: process.env.FORMSPREE_ENDPOINT,
        PUBLIC_SITE_ORIGIN: process.env.PUBLIC_SITE_ORIGIN,
      },
    });
  }

  return new Response(JSON.stringify({ ok: false, error: 'Method Not Allowed' }), {
    status: 405,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      Allow: 'POST, OPTIONS',
    },
  });
}
