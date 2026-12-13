import pricingRuntime from '../data/pricing_runtime.json';
import type { PromoPreset, PromoResolution, PromoTier } from '../types/contracts';

const PROMO_PRESETS: Record<string, PromoPreset> = pricingRuntime.promoEngine.presets;
const PROMO_TIERS: PromoTier[] = [...pricingRuntime.promoEngine.tiers].sort(
  (a, b) => b.minSubtotalCad - a.minSubtotalCad,
);

const REFERRAL_CODE_PATTERN = /^[a-z0-9_-]{2,24}$/i;
const STANDALONE_FRIEND_REFERRAL_PATTERN = /^[a-z][a-z0-9_-]*30$/i;
const REFERRAL_MIN_SUBTOTAL_CAD = 129;
const REFERRAL_DISCOUNT_CAD = 30;
const REFERRAL_BADGE = '$30 Referral Credit (Give $30, Get $30)';

export type SupportedPromoCode =
  | '25'
  | '50'
  | '100'
  | 'holiday50'
  | 'welcome25'
  | 'move50'
  | 'friend30';

export interface HeadlinePromoPreset extends PromoPreset {
  shortLabel: string;
}

export function formatShortPromoLabel(discountCad: number): string {
  const cleanAmount = Number.isFinite(discountCad) ? Math.max(0, Math.round(discountCad)) : 0;
  return `$${cleanAmount} OFF`;
}

export function interpolatePromoToken(template: string, discountCad: number): string {
  return String(template ?? '').replace(/\{PROMO\}/g, formatShortPromoLabel(discountCad));
}

function normalizePromoCode(raw?: string | null): string {
  if (!raw) {
    return '';
  }
  const trimmed = String(raw).trim();
  if (!trimmed) {
    return '';
  }
  if (trimmed.startsWith('?') || trimmed.includes('=')) {
    const queryStr = trimmed.includes('?') ? trimmed.slice(trimmed.indexOf('?') + 1) : trimmed;
    const params = new URLSearchParams(queryStr);
    const paramVal = params.get('promo') ?? params.get('offer') ?? '';
    return paramVal.trim().toLowerCase();
  }
  return trimmed.toLowerCase();
}

function lookupPreset(code?: string | null): PromoPreset | undefined {
  const normalized = normalizePromoCode(code);
  if (!normalized) {
    return undefined;
  }
  return Object.prototype.hasOwnProperty.call(PROMO_PRESETS, normalized)
    ? PROMO_PRESETS[normalized]
    : undefined;
}

export function extractReferralCode(raw?: string | null): string {
  if (!raw) {
    return '';
  }
  const trimmed = String(raw).trim();
  if (!trimmed) {
    return '';
  }

  if (trimmed.toLowerCase().startsWith('ref:')) {
    const candidate = trimmed.slice(4).trim();
    return REFERRAL_CODE_PATTERN.test(candidate) ? candidate.toUpperCase() : '';
  }

  if (trimmed.startsWith('?') || trimmed.includes('=')) {
    const queryStr = trimmed.includes('?') ? trimmed.slice(trimmed.indexOf('?') + 1) : trimmed;
    const params = new URLSearchParams(queryStr);
    const candidate = (params.get('ref') ?? '').trim();
    return REFERRAL_CODE_PATTERN.test(candidate) ? candidate.toUpperCase() : '';
  }

  const lower = trimmed.toLowerCase();
  if (
    trimmed.length >= 4 &&
    trimmed.length <= 24 &&
    STANDALONE_FRIEND_REFERRAL_PATTERN.test(trimmed) &&
    !Object.prototype.hasOwnProperty.call(PROMO_PRESETS, lower)
  ) {
    return trimmed.toUpperCase();
  }

  return '';
}

function toTierResolution(tier: PromoTier): PromoResolution {
  return {
    appliedCode: `tier_${tier.discountCad}`,
    discountCad: tier.discountCad,
    badge: tier.badge,
    isUrlOverride: false,
  };
}

export function resolvePromo(
  subtotalBeforeDiscountsCad: number,
  promoQuery?: string | null,
): PromoResolution {
  const safeSubtotal = Number.isFinite(subtotalBeforeDiscountsCad)
    ? Math.max(0, subtotalBeforeDiscountsCad)
    : 0;

  const qualifyingTier = PROMO_TIERS.find((tier) => safeSubtotal >= tier.minSubtotalCad);

  const preset = lookupPreset(promoQuery);
  if (preset) {
    const minRequired = preset.minSubtotalCad ?? 0;
    if (preset.code === 'friend30') {
      if (safeSubtotal >= Math.max(REFERRAL_MIN_SUBTOTAL_CAD, minRequired)) {
        if (qualifyingTier && qualifyingTier.discountCad > preset.discountCad) {
          return toTierResolution(qualifyingTier);
        }
        return {
          appliedCode: preset.code,
          discountCad: preset.discountCad,
          badge: preset.badge,
          isUrlOverride: true,
        };
      }
    } else if (safeSubtotal >= minRequired) {
      return {
        appliedCode: preset.code,
        discountCad: preset.discountCad,
        badge: preset.badge,
        isUrlOverride: true,
      };
    }
  }

  const referralCode = extractReferralCode(promoQuery);
  if (referralCode && safeSubtotal >= REFERRAL_MIN_SUBTOTAL_CAD) {
    if (qualifyingTier && qualifyingTier.discountCad > REFERRAL_DISCOUNT_CAD) {
      return toTierResolution(qualifyingTier);
    }
    return {
      appliedCode: 'friend30',
      discountCad: REFERRAL_DISCOUNT_CAD,
      badge: REFERRAL_BADGE,
      isUrlOverride: true,
    };
  }

  if (qualifyingTier) {
    return toTierResolution(qualifyingTier);
  }

  return {
    appliedCode: 'none',
    discountCad: 0,
    badge: '',
    isUrlOverride: false,
  };
}

export function getHeadlinePromo(
  promoQuery?: string | null,
  fallbackCode: string = '25',
): HeadlinePromoPreset {
  const matched =
    lookupPreset(promoQuery) ??
    (extractReferralCode(promoQuery) ? PROMO_PRESETS['friend30'] : undefined) ??
    lookupPreset(fallbackCode) ??
    PROMO_PRESETS['25'];

  return {
    ...matched,
    shortLabel: formatShortPromoLabel(matched.discountCad),
  };
}
