import {
  type LeadPipelineEnv,
  processLeadSubmission,
} from '../../src/lib/lead-pipeline';
import {
  checkLeadRateLimit,
  extractClientIp,
  isAllowedLeadOrigin,
  LEAD_RATE_LIMIT_WINDOW_SECONDS,
  readBoundedJson,
  resolveAllowedOrigin,
} from '../../src/lib/rate-limit';
import type { LeadSubmissionResult } from '../../src/types/contracts';

const MAX_LEAD_BODY_BYTES = 6_500_000;

export interface PagesFunctionContext<Env = LeadPipelineEnv> {
  request: Request;
  env: Env;
  params?: Record<string, string | string[]>;
  waitUntil?: (promise: Promise<unknown>) => void;
  fetchImpl?: typeof fetch;
}

function buildCorsHeaders(
  originHeader: string | null | undefined,
  env?: LeadPipelineEnv,
): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': resolveAllowedOrigin(originHeader, env),
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

function jsonResponse(
  payload: LeadSubmissionResult | Record<string, unknown>,
  status: number,
  extraHeaders: Record<string, string>,
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

function errorLeadPayload(error: string): LeadSubmissionResult {
  return {
    ok: false,
    leadId: '',
    finalPreTaxCad: 0,
    areaName: '',
    smsPrefillHref: 'sms:+17807101503',
    telegramDispatched: false,
    capiDispatched: false,
    mode: 'demo',
    error,
  };
}

export async function onRequestOptions(
  context?: Partial<PagesFunctionContext<LeadPipelineEnv>>,
): Promise<Response> {
  const originHeader = context?.request?.headers.get('Origin') ?? null;
  if (originHeader && !isAllowedLeadOrigin(originHeader, context?.env)) {
    return jsonResponse(
      { ok: false, error: 'Forbidden origin.' },
      403,
      buildCorsHeaders(null, context?.env),
    );
  }
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(originHeader, context?.env),
  });
}

export async function onRequestPost(
  context: PagesFunctionContext<LeadPipelineEnv>,
): Promise<Response> {
  const originHeader = context.request.headers.get('Origin');
  if (originHeader && !isAllowedLeadOrigin(originHeader, context.env)) {
    return jsonResponse(
      errorLeadPayload('Origin not allowed.'),
      403,
      buildCorsHeaders(null, context.env),
    );
  }

  const fetchSite = context.request.headers.get('Sec-Fetch-Site')?.trim().toLowerCase();
  if (fetchSite === 'cross-site' && !isAllowedLeadOrigin(originHeader, context.env)) {
    return jsonResponse(
      errorLeadPayload('Origin not allowed.'),
      403,
      buildCorsHeaders(null, context.env),
    );
  }

  const corsHeaders = buildCorsHeaders(originHeader, context.env);

  const contentLengthHeader = context.request.headers.get('content-length');
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_LEAD_BODY_BYTES) {
      return jsonResponse(
        errorLeadPayload('Request payload exceeds maximum allowed size.'),
        400,
        corsHeaders,
      );
    }
  }

  const rateLimit = await checkLeadRateLimit(context.request, context.env, {
    fetchImpl: context.fetchImpl,
  });
  if (!rateLimit.allowed) {
    return jsonResponse(
      errorLeadPayload(
        'Too many quote requests. Please wait a few minutes or text +1 (780) 710-1503 directly.',
      ),
      429,
      {
        ...corsHeaders,
        'Retry-After': String(rateLimit.retryAfterSeconds || LEAD_RATE_LIMIT_WINDOW_SECONDS),
      },
    );
  }

  const parsedBody = await readBoundedJson(context.request, MAX_LEAD_BODY_BYTES);
  if (!parsedBody.ok) {
    return jsonResponse(
      errorLeadPayload(
        parsedBody.reason === 'too_large'
          ? 'Request payload exceeds maximum allowed size.'
          : 'Malformed JSON body.',
      ),
      400,
      corsHeaders,
    );
  }

  const extractedIp = extractClientIp(context.request);
  const clientIpAddress = extractedIp === 'unknown' ? undefined : extractedIp;

  const clientUserAgent = context.request.headers.get('User-Agent') ?? undefined;
  const referer = context.request.headers.get('Referer') ?? originHeader ?? undefined;

  const result = await processLeadSubmission(parsedBody.data, context.env, {
    clientIpAddress,
    clientUserAgent,
    eventSourceUrl: referer,
    fetchImpl: context.fetchImpl,
    waitUntil: context.waitUntil,
  });

  return jsonResponse(result, result.ok ? 200 : 400, corsHeaders);
}
