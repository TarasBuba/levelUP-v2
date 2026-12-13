import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const websiteRoot = resolve(__dirname, '..');
const devVarsPath = resolve(websiteRoot, '.dev.vars');

function loadEnvVars() {
  const merged = {};
  if (existsSync(devVarsPath)) {
    const raw = readFileSync(devVarsPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) {
        continue;
      }
      const eqIndex = trimmed.indexOf('=');
      if (eqIndex <= 0) {
        continue;
      }
      const key = trimmed.slice(0, eqIndex).trim();
      let value = trimmed.slice(eqIndex + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      merged[key] = value;
    }
  }
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) {
      merged[key] = value;
    }
  }
  return merged;
}

function parseTopicId(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!/^\d+$/.test(trimmed)) {
    return undefined;
  }
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function printUsage() {
  console.log(
    [
      'LevelUp Cleaning — Telegram & Lead Delivery Test CLI',
      '',
      'Usage:',
      '  node scripts/test-telegram-and-form.mjs --get-chat-id',
      '  node scripts/test-telegram-and-form.mjs --test-telegram',
      '  node scripts/test-telegram-and-form.mjs --test-web3forms',
      '  node scripts/test-telegram-and-form.mjs --test-api <url>',
      '',
      'Reads configuration from website/.dev.vars and process.env.',
    ].join('\n'),
  );
}

async function runGetChatId(env) {
  const token = String(env.TELEGRAM_BOT_TOKEN ?? '').trim();
  if (!token || token.includes('EXAMPLE_PLACEHOLDER')) {
    console.error('Missing real TELEGRAM_BOT_TOKEN in .dev.vars or environment.');
    process.exit(1);
  }

  const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=50`, {
    signal: AbortSignal.timeout(10_000),
  });
  const data = await res.json();

  if (!res.ok || !data.ok) {
    console.error('Telegram getUpdates failed:', JSON.stringify(data, null, 2));
    if (String(data.description ?? '').toLowerCase().includes('webhook')) {
      console.error('Note: getUpdates requires webhook to be temporarily unset or absent.');
    }
    process.exit(1);
  }

  const discovered = new Map();
  for (const update of data.result ?? []) {
    const container =
      update.message ??
      update.edited_message ??
      update.channel_post ??
      update.my_chat_member ??
      null;
    const chat = container?.chat;
    if (!chat || chat.id === undefined) {
      continue;
    }
    const id = String(chat.id);
    const label =
      chat.title ??
      (chat.username ? `@${chat.username}` : undefined) ??
      [chat.first_name, chat.last_name].filter(Boolean).join(' ') ??
      'Unknown';
    const threadId = container?.message_thread_id;
    const existing = discovered.get(id);
    const topics = existing ? existing.topics : new Set();
    if (typeof threadId === 'number' && threadId > 0) {
      topics.add(threadId);
    }
    discovered.set(id, {
      id,
      type: String(chat.type ?? 'unknown'),
      label: label || 'Unknown',
      topics,
    });
  }

  if (discovered.size === 0) {
    console.log(
      'No recent chats found in getUpdates. Send /start inside your Telegram group or DM with the bot, then re-run --get-chat-id.',
    );
    return;
  }

  console.log('Discovered Telegram chats:');
  for (const entry of discovered.values()) {
    const topicNote =
      entry.topics.size > 0 ? ` | topic_ids=${Array.from(entry.topics).join(',')}` : '';
    console.log(`  TELEGRAM_CHAT_ID=${entry.id}  [${entry.type}]  ${entry.label}${topicNote}`);
  }
}

async function runTestTelegram(env) {
  const token = String(env.TELEGRAM_BOT_TOKEN ?? '').trim();
  const chatIds = String(env.TELEGRAM_CHAT_ID ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  const topicId = parseTopicId(env.TELEGRAM_TOPIC_ID);

  if (!token || token.includes('EXAMPLE_PLACEHOLDER')) {
    console.error('Missing real TELEGRAM_BOT_TOKEN in .dev.vars or environment.');
    process.exit(1);
  }
  if (chatIds.length === 0) {
    console.error('Missing TELEGRAM_CHAT_ID in .dev.vars or environment. Run --get-chat-id first.');
    process.exit(1);
  }

  let allOk = true;
  const nowIso = new Date().toISOString();

  for (const chatId of chatIds) {
    const payload = {
      chat_id: chatId,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      text: [
        '🌿 <b>LevelUp Cleaning — Test Telegram Alert</b>',
        '',
        `✅ Bot connection verified at <code>${nowIso}</code>`,
        `📍 Chat ID: <code>${chatId}</code>`,
        ...(topicId !== undefined ? [`🧵 Topic ID: <code>${topicId}</code>`] : []),
      ].join('\n'),
    };
    if (topicId !== undefined) {
      payload.message_thread_id = topicId;
    }

    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });
    const json = await res.json();
    console.log(
      `Telegram -> chat_id=${chatId}: HTTP ${res.status} ok=${Boolean(json.ok)} message_id=${json.result?.message_id ?? 'n/a'}`,
    );
    if (!res.ok || !json.ok) {
      console.error(JSON.stringify(json, null, 2));
      allOk = false;
    }
  }

  if (!allOk) {
    process.exit(1);
  }
}

async function runTestWeb3Forms(env) {
  const accessKey = String(env.WEB3FORMS_ACCESS_KEY ?? '').trim();
  if (!accessKey) {
    console.error('Missing WEB3FORMS_ACCESS_KEY in .dev.vars or environment.');
    process.exit(1);
  }

  const testLeadId = `LU-TEST-${Date.now().toString(36).toUpperCase()}`;
  const res = await fetch('https://api.web3forms.com/submit', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      access_key: accessKey,
      subject: `Test LevelUp Lead #${testLeadId} — Move-Out Inspection Clean ($294 CAD)`,
      from_name: 'LevelUp Cleaning Website',
      replyto: 'hello@levelupcleaning.ca',
      name: 'LevelUp Delivery Test',
      phone: '+1 (780) 710-1503',
      email: 'hello@levelupcleaning.ca',
      area: 'Windermere (T6W)',
      service: 'Move-Out / Move-In Inspection Clean',
      quote_summary: 'Move-Out / Move-In Inspection Clean — $294 CAD (+ 5% AB GST est. $14.70)',
      total_cad: 294,
      preferred_date: 'Test Verification Run',
      notes: 'Automated delivery check from scripts/test-telegram-and-form.mjs',
      lead_id: testLeadId,
      lead_type: 'residential_quote',
    }),
    signal: AbortSignal.timeout(10_000),
  });

  const json = await res.json();
  console.log(`Web3Forms: HTTP ${res.status}`, JSON.stringify(json, null, 2));
  if (!res.ok || !json.success) {
    process.exit(1);
  }
}

async function runTestApi(targetUrl, env) {
  let parsedUrl;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    console.error(`Invalid API URL: ${targetUrl}`);
    process.exit(1);
  }

  const originHeader = String(env.PUBLIC_SITE_ORIGIN ?? '').trim() || parsedUrl.origin;
  const payload = {
    leadType: 'residential_quote',
    name: 'LevelUp Smoke Test',
    phone: '(780) 710-1503',
    email: 'hello@levelupcleaning.ca',
    postalCode: 'T6W 1A2',
    preferredDate: 'Flexible — API verification',
    hasPets: false,
    notes: 'Automated test from scripts/test-telegram-and-form.mjs',
    caslSmsConsent: true,
    honeypot: '',
    formStartedAtMs: Date.now() - 5000,
    quoteInput: {
      mode: 'flat_rate',
      service: 'move_out',
      bedrooms: 2,
      bathrooms: 2,
      frequency: 'one_time',
      addons: ['inside_oven'],
    },
    attribution: {
      landingPath: '/pricing',
      utmSource: 'cli_smoke_test',
    },
  };

  const res = await fetch(parsedUrl.toString(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: originHeader,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(12_000),
  });

  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    console.error(`API ${parsedUrl.toString()} returned non-JSON HTTP ${res.status}:`, text);
    process.exit(1);
  }

  console.log(`API ${parsedUrl.toString()}: HTTP ${res.status}`, JSON.stringify(json, null, 2));
  if (!res.ok || !json.ok) {
    process.exit(1);
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    printUsage();
    return;
  }

  const env = loadEnvVars();
  let ranAction = false;

  if (args.includes('--get-chat-id')) {
    ranAction = true;
    await runGetChatId(env);
  }
  if (args.includes('--test-telegram')) {
    ranAction = true;
    await runTestTelegram(env);
  }
  if (args.includes('--test-web3forms')) {
    ranAction = true;
    await runTestWeb3Forms(env);
  }

  const apiFlagIndex = args.indexOf('--test-api');
  if (apiFlagIndex !== -1) {
    const targetUrl = args[apiFlagIndex + 1];
    if (!targetUrl || targetUrl.startsWith('--')) {
      console.error('Missing URL argument after --test-api.');
      process.exit(1);
    }
    ranAction = true;
    await runTestApi(targetUrl, env);
  }

  if (!ranAction) {
    console.error(`Unknown option(s): ${args.join(' ')}`);
    printUsage();
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
