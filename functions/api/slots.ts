import {
  getSlotsStatus,
  readWeeklySlotsRaw,
  type SlotsStorageEnv,
} from '../../src/lib/slots';

export type SlotsEnv = SlotsStorageEnv;

export interface SlotsFunctionContext {
  request: Request;
  env?: SlotsEnv;
  params?: Record<string, string | string[]>;
  waitUntil?: (promise: Promise<unknown>) => void;
  fetchImpl?: typeof fetch;
}

export async function onRequestGet(context: SlotsFunctionContext): Promise<Response> {
  const rawValue = await readWeeklySlotsRaw(context.env, context.fetchImpl);
  const status = getSlotsStatus(rawValue);

  return new Response(JSON.stringify(status), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
