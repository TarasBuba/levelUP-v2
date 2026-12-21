import { onRequestGet } from '../functions/api/slots';

export const config = { runtime: 'edge' };

export default async function handler(request: Request): Promise<Response> {
  if (request.method.toUpperCase() === 'GET') {
    const kvShim =
      process.env.WEEKLY_OPEN_SLOTS !== undefined
        ? {
            async get(key: string) {
              if (key === 'weekly_open_slots') {
                return process.env.WEEKLY_OPEN_SLOTS ?? null;
              }
              return null;
            },
            async put() {},
          }
        : undefined;

    return onRequestGet({
      request,
      env: {
        UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
        UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
        ...(kvShim ? { LEVELUP_KV: kvShim } : {}),
      },
    });
  }

  return new Response(JSON.stringify({ ok: false, error: 'Method Not Allowed' }), {
    status: 405,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      Allow: 'GET',
    },
  });
}
