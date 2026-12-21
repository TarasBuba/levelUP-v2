import type {
  AttributionData,
  LeadSubmissionPayload,
  LeadSubmissionResult,
} from '../types/contracts';

export const BUSINESS_PHONE_DISPLAY = '+1 (780) 710-1503';
export const BUSINESS_SMS_URI = 'sms:+17807101503';
export const LEAD_DRAFT_KEY = 'lu_lead_draft_v1';

export interface LeadDraft {
  name?: string;
  phone?: string;
  email?: string;
  preferredDate?: string;
  notes?: string;
}

export interface LeadPostOutcome {
  ok: boolean;
  status: number;
  data: LeadSubmissionResult | null;
  error?: string;
  isJson: boolean;
}

export function buildSmsUri(body?: string): string {
  return body ? `${BUSINESS_SMS_URI}?&body=${encodeURIComponent(body)}` : BUSINESS_SMS_URI;
}

export function loadLeadDraft(): LeadDraft {
  try {
    const raw = sessionStorage.getItem(LEAD_DRAFT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as LeadDraft) : {};
  } catch {
    return {};
  }
}

export function saveLeadDraft(partial: LeadDraft): void {
  try {
    const prev = loadLeadDraft();
    sessionStorage.setItem(LEAD_DRAFT_KEY, JSON.stringify({ ...prev, ...partial }));
  } catch {
    return;
  }
}

export function bindDraftInputs(fields: {
  name?: HTMLInputElement | null;
  phone?: HTMLInputElement | null;
  email?: HTMLInputElement | null;
  preferredDate?: HTMLInputElement | null;
  notes?: HTMLTextAreaElement | null;
}): void {
  const draft = loadLeadDraft();
  if (fields.name && !fields.name.value && draft.name) fields.name.value = draft.name;
  if (fields.phone && !fields.phone.value && draft.phone) fields.phone.value = draft.phone;
  if (fields.email && !fields.email.value && draft.email) fields.email.value = draft.email;
  if (fields.preferredDate && !fields.preferredDate.value && draft.preferredDate) {
    fields.preferredDate.value = draft.preferredDate;
  }
  if (fields.notes && !fields.notes.value && draft.notes) fields.notes.value = draft.notes;

  const persist = () => {
    const partial: LeadDraft = {};
    if (fields.name) partial.name = fields.name.value;
    if (fields.phone) partial.phone = fields.phone.value;
    if (fields.email) partial.email = fields.email.value;
    if (fields.preferredDate) partial.preferredDate = fields.preferredDate.value;
    if (fields.notes) partial.notes = fields.notes.value;
    saveLeadDraft(partial);
  };

  Object.values(fields).forEach((el) => el?.addEventListener('input', persist));
}

function readCookie(name: string): string | undefined {
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.split('=')[1] || '') : undefined;
}

function generateEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `lup-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function collectLeadAttribution(fallbackEventId?: string): AttributionData {
  const params = new URLSearchParams(window.location.search);
  const fbclid = params.get('fbclid') || undefined;
  const fbp = readCookie('_fbp');
  const fbc = readCookie('_fbc') || (fbclid ? `fb.1.${Date.now()}.${fbclid}` : undefined);

  return {
    fbclid,
    fbp,
    fbc,
    gclid: params.get('gclid') || undefined,
    utmSource: params.get('utm_source') || undefined,
    utmMedium: params.get('utm_medium') || undefined,
    utmCampaign: params.get('utm_campaign') || undefined,
    landingPath: window.location.pathname,
    eventId: fallbackEventId || generateEventId(),
  };
}

export function setCaslHighlight(caslWrap: HTMLElement | null, invalid: boolean): void {
  if (!caslWrap) return;
  caslWrap.classList.toggle('border-brass', invalid);
  caslWrap.classList.toggle('bg-brass/15', invalid);
}

export function renderFormError(
  errorEl: HTMLElement | null,
  message: string,
  includeSmsCta?: boolean | string,
): void {
  if (!errorEl) return;
  errorEl.replaceChildren();
  const textEl = document.createElement('p');
  textEl.textContent = message;
  errorEl.appendChild(textEl);
  if (includeSmsCta) {
    const cta = document.createElement('a');
    cta.href = typeof includeSmsCta === 'string' ? includeSmsCta : BUSINESS_SMS_URI;
    cta.textContent = `Text ${BUSINESS_PHONE_DISPLAY}`;
    cta.className =
      'mt-2.5 inline-flex min-h-[44px] items-center justify-center rounded-md bg-eucalyptus px-4 py-2 text-xs sm:text-sm font-semibold text-linen transition hover:bg-eucalyptus-hover';
    errorEl.appendChild(cta);
  }
  errorEl.hidden = false;
}

export async function postLeadSubmission(
  payload: LeadSubmissionPayload,
): Promise<LeadPostOutcome> {
  try {
    const res = await fetch('/api/lead', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });

    if (res.status === 429) {
      return {
        ok: false,
        status: 429,
        data: null,
        isJson: false,
        error:
          'Too many requests were sent in a short time. Please wait a few minutes or text our Edmonton team directly.',
      };
    }

    if (res.status === 403) {
      return {
        ok: false,
        status: 403,
        data: null,
        isJson: false,
        error:
          'This request could not be verified automatically. Please refresh the page or text our Edmonton team directly.',
      };
    }

    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return {
        ok: res.ok,
        status: res.status,
        data: null,
        isJson: false,
      };
    }

    const data = (await res.json()) as LeadSubmissionResult;
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        status: res.status,
        data,
        isJson: true,
        error: data.error || `Could not submit request. Please text ${BUSINESS_PHONE_DISPLAY}.`,
      };
    }

    return {
      ok: true,
      status: res.status,
      data,
      isJson: true,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      isJson: false,
      error: `Network connection interrupted. Text our Edmonton team directly at ${BUSINESS_PHONE_DISPLAY}.`,
    };
  }
}
