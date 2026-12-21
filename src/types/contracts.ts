export type ServiceId = 'move_out' | 'deep_clean' | 'regular' | 'airbnb' | 'hourly';

export type PackageServiceId = Exclude<ServiceId, 'hourly'>;

export type Frequency = 'one_time' | 'weekly' | 'biweekly' | 'monthly';

export type AddonId =
  | 'inside_oven'
  | 'inside_fridge'
  | 'inside_cabinets'
  | 'interior_windows'
  | 'wall_spot_wash'
  | 'heavy_pet_hair'
  | 'basement_suite';

export interface PromoPreset {
  code: string;
  discountCad: number;
  badge: string;
  minSubtotalCad?: number;
}

export interface PromoTier {
  minSubtotalCad: number;
  discountCad: number;
  badge: string;
}

export interface PromoResolution {
  appliedCode: string;
  discountCad: number;
  badge: string;
  isUrlOverride: boolean;
}

export interface PostalLookupResult {
  valid: boolean;
  normalizedFsa: string;
  areaName: string;
  municipality: string;
  zoneLabel: string;
  travelFeeCad: number;
  message: string;
}

export interface QuoteInput {
  mode: 'flat_rate' | 'hourly';
  service: ServiceId;
  bedrooms?: number;
  bathrooms?: number;
  frequency?: Frequency;
  addons?: AddonId[];
  hours?: number;
  cleaners?: number;
  postalCode?: string;
  promoQuery?: string | null;
}

export interface AddonBreakdownItem {
  id: AddonId;
  label: string;
  regularPriceCad: number;
  chargedPriceCad: number;
  includedFree: boolean;
}

export interface QuoteBreakdown {
  mode: 'flat_rate' | 'hourly';
  service: ServiceId;
  serviceTitle: string;
  basePriceCad: number;
  extraBathroomFeeCad: number;
  addonsTotalCad: number;
  includedFreeSavingsCad: number;
  addonsDetail: AddonBreakdownItem[];
  travelFeeCad: number;
  subtotalBeforeDiscountsCad: number;
  frequencyDiscountPct: number;
  frequencyDiscountCad: number;
  promo: PromoResolution;
  finalPreTaxCad: number;
  estimatedGstCad: number;
  competitorMedianCad: number;
  competitorSavingsCad: number;
}

export interface SnapPhotoAttachment {
  filename: string;
  mimeType: string;
  base64Data: string;
}

export interface AttributionData {
  fbclid?: string;
  fbp?: string;
  fbc?: string;
  gclid?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  landingPath?: string;
  eventId?: string;
}

export type LeadType = 'residential_quote' | 'b2b_partner' | 'gift_certificate';

export interface B2BPartnerDetails {
  companyOrRole: 'realtor' | 'property_manager' | 'airbnb_host' | 'developer';
  propertiesCount: number;
  preferredTurnoverWindow: string;
  monthlyFrequency: string;
}

export interface GiftCertificateDetails {
  amountCad: number;
  recipientName: string;
  personalMessage?: string;
  deliveryMethod: 'email' | 'sms' | 'printable_pdf';
}

export interface KvPutOptions {
  expirationTtl?: number;
}

export interface KvNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: KvPutOptions): Promise<void>;
}

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): {
    run(): Promise<unknown>;
  };
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
}

export interface LeadPipelineEnv {
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  TELEGRAM_TOPIC_ID?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  META_PIXEL_ID?: string;
  META_CAPI_TOKEN?: string;
  META_TEST_EVENT_CODE?: string;
  LEVELUP_KV?: KvNamespaceLike;
  LEVELUP_DB?: D1DatabaseLike;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  GOOGLE_SHEETS_WEBHOOK_URL?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  LEAD_NOTIFY_EMAIL?: string;
  WEB3FORMS_ACCESS_KEY?: string;
  FORMSPREE_ENDPOINT?: string;
  PUBLIC_SITE_ORIGIN?: string;
}

export interface LeadSubmissionPayload {
  leadType?: LeadType;
  name: string;
  phone: string;
  email?: string;
  postalCode: string;
  preferredDate?: string;
  hasPets?: boolean;
  notes?: string;
  caslSmsConsent: boolean;
  honeypot?: string;
  formStartedAtMs?: number;
  quoteInput: QuoteInput;
  b2bDetails?: B2BPartnerDetails;
  giftDetails?: GiftCertificateDetails;
  snapPhotos?: SnapPhotoAttachment[];
  attribution?: AttributionData;
}

export interface LeadSubmissionResult {
  ok: boolean;
  leadId: string;
  finalPreTaxCad: number;
  areaName: string;
  smsPrefillHref: string;
  telegramDispatched: boolean;
  capiDispatched: boolean;
  ledgerSaved?: boolean;
  sheetsDispatched?: boolean;
  confirmationEmailSent?: boolean;
  adminEmailSent?: boolean;
  formProviderDispatched?: boolean;
  mode: 'live' | 'demo';
  error?: string;
}

export interface HotspotItem {
  id: string;
  label: string;
  xPct: number;
  yPct: number;
  detail: string;
  competitorNote: string;
  levelupStandard: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface PageSeoConfig {
  title: string;
  description: string;
  canonicalPath: string;
  noindex?: boolean;
  ogImage?: string;
  preloadHeroImage?: string;
  preloadHeroImageSrcset?: string;
  preloadHeroImageSizes?: string;
  serviceSchema?: {
    name: string;
    description: string;
    lowPriceCad: number;
    highPriceCad: number;
  };
  offerCatalogSchema?: {
    name: string;
    description: string;
    items: Array<{
      name: string;
      description: string;
      priceCad: number;
      urlPath: string;
    }>;
  };
  checklistItemListSchema?: {
    name: string;
    items: string[];
  };
  faqs?: FaqItem[];
  breadcrumbs?: Array<{ name: string; path: string }>;
}

export interface AreaHubData {
  slug: string;
  title: string;
  metaTitle: string;
  metaDescription: string;
  fsaCodes: string[];
  neighborhoods: string[];
  housingProfile: string;
  parkingAndAccessNotes: string;
  localPainPoints: string[];
  popularPackage: PackageServiceId;
  sampleQuotes: Array<{ label: string; priceCad: number; includes: string }>;
  faqs: FaqItem[];
}

export interface GuideArticle {
  slug: string;
  title: string;
  metaTitle: string;
  metaDescription: string;
  publishedDate: string;
  readTimeMinutes: number;
  category: string;
  heroImage: string;
  summary: string;
  surfaceSafetyWarning: string;
  sections: Array<{ heading: string; paragraphs: string[]; bullets?: string[] }>;
  faqs: FaqItem[];
}
