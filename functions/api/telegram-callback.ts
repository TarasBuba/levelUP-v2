import {
  parseTelegramChatIds,
  parseTelegramTopicId,
} from '../../src/lib/lead-pipeline';
import { createFetchTimeoutSignal } from '../../src/lib/rate-limit';
import {
  parseSlotsValue,
  type SlotsStorageEnv,
  writeWeeklySlots,
} from '../../src/lib/slots';

export interface TelegramCallbackEnv extends SlotsStorageEnv {
  TELEGRAM_WEBHOOK_SECRET?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  TELEGRAM_TOPIC_ID?: string;
  PUBLIC_SITE_ORIGIN?: string;
}

export interface TelegramFunctionContext {
  request: Request;
  env: TelegramCallbackEnv;
  params?: Record<string, string | string[]>;
  waitUntil?: (promise: Promise<unknown>) => void;
  fetchImpl?: typeof fetch;
}

interface TelegramUser {
  id?: number | string;
}

interface TelegramChat {
  id?: number | string;
}

interface TelegramMessage {
  from?: TelegramUser;
  chat?: TelegramChat;
  message_thread_id?: number;
  text?: string;
}

interface TelegramUpdate {
  message?: TelegramMessage;
}

const SLOTS_COMMAND_REGEX = /^\/slots(?:@[A-Za-z0-9_]+)?\s+([0-9])\s*$/i;

export async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    globalThis.crypto.subtle.digest('SHA-256', encoder.encode(String(a ?? ''))),
    globalThis.crypto.subtle.digest('SHA-256', encoder.encode(String(b ?? ''))),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

function jsonResponse(payload: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function isAuthorizedTelegramSource(
  chatId: string,
  senderId: string,
  allowedIds: readonly string[],
): boolean {
  if (allowedIds.length === 0) {
    return false;
  }
  if (chatId && allowedIds.includes(chatId)) {
    return true;
  }
  return Boolean(senderId && allowedIds.includes(senderId));
}

export async function onRequestPost(context: TelegramFunctionContext): Promise<Response> {
  const configuredSecret = context.env?.TELEGRAM_WEBHOOK_SECRET?.trim() ?? '';
  if (!configuredSecret) {
    return jsonResponse(
      { ok: false, error: 'Unauthorized: webhook secret is not configured.' },
      401,
    );
  }

  const providedSecret =
    context.request.headers.get('X-Telegram-Bot-Api-Secret-Token') ?? '';
  if (!providedSecret) {
    return jsonResponse(
      { ok: false, error: 'Unauthorized: missing secret token header.' },
      401,
    );
  }

  const secretMatches = await constantTimeEqual(providedSecret, configuredSecret);
  if (!secretMatches) {
    return jsonResponse(
      { ok: false, error: 'Forbidden: invalid webhook secret token.' },
      403,
    );
  }

  let update: TelegramUpdate;
  try {
    update = (await context.request.json()) as TelegramUpdate;
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid Telegram update JSON.' }, 400);
  }

  if (!update.message) {
    return jsonResponse({ ok: true, action: 'ignored' }, 200);
  }

  const chatId =
    update.message.chat?.id !== undefined ? String(update.message.chat.id) : '';
  const senderId =
    update.message.from?.id !== undefined ? String(update.message.from.id) : '';
  const allowedIds = parseTelegramChatIds(context.env?.TELEGRAM_CHAT_ID);

  if (!isAuthorizedTelegramSource(chatId, senderId, allowedIds)) {
    return jsonResponse({ ok: false, error: 'Forbidden: unauthorized chat or sender.' }, 403);
  }

  const text = String(update.message.text ?? '').trim();
  if (!text.toLowerCase().startsWith('/slots')) {
    return jsonResponse({ ok: true, action: 'ignored' }, 200);
  }

  const match = SLOTS_COMMAND_REGEX.exec(text);
  if (!match) {
    return jsonResponse({ ok: false, error: 'Usage: /slots <0-9>' }, 400);
  }

  const slots = parseSlotsValue(match[1]);
  const fetcher = context.fetchImpl ?? globalThis.fetch;
  const botToken = context.env?.TELEGRAM_BOT_TOKEN?.trim() ?? '';
  const persistResult = await writeWeeklySlots(slots, context.env, fetcher);

  if (botToken && chatId) {
    const replyText = persistResult.persisted
      ? `Weekly open slots in Edmonton updated to ${slots} (${persistResult.backend === 'kv' ? 'Cloudflare KV' : 'Upstash Redis'}).`
      : `Weekly open slots (${slots}) were not saved (demo/no-KV mode). Bind LEVELUP_KV or configure Upstash Redis first.`;
    const topicId = parseTelegramTopicId(
      update.message.message_thread_id ?? context.env?.TELEGRAM_TOPIC_ID,
    );
    const replyPayload: Record<string, unknown> = {
      chat_id: chatId,
      text: replyText,
    };
    if (topicId !== undefined) {
      replyPayload.message_thread_id = topicId;
    }

    try {
      await fetcher(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(replyPayload),
        signal: createFetchTimeoutSignal(),
      });
    } catch {
      void 0;
    }
  }

  return jsonResponse(
    {
      ok: true,
      action: persistResult.persisted ? 'slots_updated' : 'slots_not_persisted',
      slots,
      persisted: persistResult.persisted,
      backend: persistResult.backend,
    },
    200,
  );
}
