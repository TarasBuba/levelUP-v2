import {
  escapeTelegramHtml,
  parseTelegramChatIds,
  parseTelegramTopicId,
} from '../../src/lib/lead-pipeline';
import { createFetchTimeoutSignal, readBoundedJson } from '../../src/lib/rate-limit';
import {
  parseSlotsValue,
  readWeeklySlots,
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

const MAX_TELEGRAM_BODY_BYTES = 64_000;
const SLOTS_COMMAND_REGEX = /^\/slots(?:@[A-Za-z0-9_]+)?\s+([0-9])\s*$/i;
const STATUS_COMMAND_REGEX = /^\/(?:start|status)(?:@[A-Za-z0-9_]+)?(?:\s+.*)?$/i;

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
      'X-Content-Type-Options': 'nosniff',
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

async function sendTelegramReply(
  botToken: string,
  chatId: string,
  text: string,
  topicId: number | undefined,
  fetcher: typeof fetch,
  parseMode?: 'HTML',
): Promise<void> {
  if (!botToken || !chatId) {
    return;
  }

  const replyPayload: Record<string, unknown> = {
    chat_id: chatId,
    text,
  };
  if (topicId !== undefined) {
    replyPayload.message_thread_id = topicId;
  }
  if (parseMode) {
    replyPayload.parse_mode = parseMode;
    replyPayload.disable_web_page_preview = true;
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

  const parsedBody = await readBoundedJson(context.request, MAX_TELEGRAM_BODY_BYTES);
  if (!parsedBody.ok) {
    return jsonResponse(
      {
        ok: false,
        error:
          parsedBody.reason === 'too_large'
            ? 'Telegram update payload exceeds maximum allowed size.'
            : 'Invalid Telegram update JSON.',
      },
      400,
    );
  }
  if (!parsedBody.data || typeof parsedBody.data !== 'object' || Array.isArray(parsedBody.data)) {
    return jsonResponse({ ok: false, error: 'Invalid Telegram update JSON.' }, 400);
  }
  const update = parsedBody.data as TelegramUpdate;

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
  const fetcher = context.fetchImpl ?? globalThis.fetch;
  const botToken = context.env?.TELEGRAM_BOT_TOKEN?.trim() ?? '';
  const topicId = parseTelegramTopicId(
    update.message.message_thread_id ?? context.env?.TELEGRAM_TOPIC_ID,
  );

  if (STATUS_COMMAND_REGEX.test(text)) {
    const slotsStatus = await readWeeklySlots(context.env, fetcher);
    const statusText = [
      '✅ <b>LevelUp Cleaning Edmonton — Lead Bot Active</b>',
      '',
      'Website leads and Snap &amp; Lock photos are routed directly to this chat ($0 Upfront — Pay After Walkthrough).',
      `📅 <b>Current Weekly Slots:</b> ${escapeTelegramHtml(slotsStatus.label)}`,
      '🛠 <b>Update Open Slots:</b> send <code>/slots &lt;0-9&gt;</code> (for example, <code>/slots 3</code>).',
    ].join('\n');

    await sendTelegramReply(botToken, chatId, statusText, topicId, fetcher, 'HTML');

    return jsonResponse(
      {
        ok: true,
        action: 'status_replied',
        slots: slotsStatus.slots,
        label: slotsStatus.label,
      },
      200,
    );
  }

  if (!text.toLowerCase().startsWith('/slots')) {
    return jsonResponse({ ok: true, action: 'ignored' }, 200);
  }

  const match = SLOTS_COMMAND_REGEX.exec(text);
  if (!match) {
    return jsonResponse({ ok: false, error: 'Usage: /slots <0-9>' }, 400);
  }

  const slots = parseSlotsValue(match[1]);
  const persistResult = await writeWeeklySlots(slots, context.env, fetcher);

  const replyText = persistResult.persisted
    ? `Weekly open slots in Edmonton updated to ${slots} (${persistResult.backend === 'kv' ? 'Cloudflare KV' : 'Upstash Redis'}).`
    : `Weekly open slots (${slots}) were not saved (demo/no-KV mode). Bind LEVELUP_KV or configure Upstash Redis first.`;

  await sendTelegramReply(botToken, chatId, replyText, topicId, fetcher);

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
