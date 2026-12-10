import type { APIRoute } from 'astro';
import strategy from '../data/strategy.json';
import { INDEXABLE_ROUTES, SITE_ORIGIN, buildCanonicalUrl } from '../lib/seo';

function formatBedroomBand(baseByBedrooms: Record<string, number>): string {
  return Object.entries(baseByBedrooms)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([beds, price]) => `${beds}bd $${price}`)
    .join(' | ');
}

export function renderLlmsTxt(): string {
  const { pricing, promoEngine } = strategy;
  const pkgs = pricing.packages;

  const addonSummary = Object.values(pricing.addons)
    .map((addon) => `${addon.label}: +$${addon.priceCad} CAD`)
    .join('; ');

  const canonicalLines = INDEXABLE_ROUTES.map(
    (route) => `- ${buildCanonicalUrl(route)}`,
  ).join('\n');

  return [
    '# LevelUp Cleaning — Edmonton & Capital Region Eco Home & Move-Out Cleaning',
    '',
    '> LevelUp Cleaning (LevelUp Cleaning Services Ltd., EST. 2024 • EDMONTON, AB) provides transparent flat-rate and hourly residential, move-out/move-in inspection, 50-point deep reset, and short-term rental cleaning across Greater Edmonton, Alberta, Canada using 100% pet-safe and kid-safe botanical formulas.',
    '',
    '## Canonical Business & Contact Facts',
    `- Brand Name: LevelUp Cleaning (Legal Name: LevelUp Cleaning Services Ltd.)`,
    `- Founded: 2024 in Edmonton, Alberta, Canada`,
    `- Website: ${SITE_ORIGIN}`,
    `- Phone & SMS: +1 (780) 710-1503 (tel:+17807101503 / sms:+17807101503)`,
    `- Email: hello@levelupcleaning.ca`,
    `- Instagram: @levelupcleaning.yeg (https://www.instagram.com/levelupcleaning.yeg/)`,
    `- Languages Spoken: Canadian English & Ukrainian (en-CA, uk)`,
    `- Currency & Tax Rule: All headline prices are pre-tax CAD (${pricing.taxDisplayNote}). Minimum order floor: $${pricing.minimumFloorCad} CAD pre-tax.`,
    '',
    '## Transparent Edmonton Pricing Bands ($129–$595 Pre-Tax CAD)',
    `- Full Transparent Pricing Guide: ${buildCanonicalUrl('/pricing')} — complete 1–5 bedroom flat-rate tables, hourly pricing, recurring discounts, Move-Out $135 appliance bundle savings and travel zones.`,
    `- ${pkgs.airbnb.title}: $129–$339 CAD pre-tax (${formatBedroomBand(pkgs.airbnb.baseByBedrooms)}) ${pricing.taxDisplayNote}.`,
    `- ${pkgs.regular.title}: $139–$335 CAD pre-tax (${formatBedroomBand(pkgs.regular.baseByBedrooms)}) ${pricing.taxDisplayNote}. Recurring loyalty discounts: 15% OFF Weekly, 10% OFF Bi-Weekly, 5% OFF Monthly.`,
    `- ${pkgs.deep_clean.title}: $219–$499 CAD pre-tax (${formatBedroomBand(pkgs.deep_clean.baseByBedrooms)}) ${pricing.taxDisplayNote}.`,
    `- ${pkgs.move_out.title}: $245–$595 CAD pre-tax (${formatBedroomBand(pkgs.move_out.baseByBedrooms)}) ${pricing.taxDisplayNote}. Includes Inside Oven ($45), Inside Fridge ($45), and Inside Cabinets ($45) FREE ($135 bundle value included at $0 extra) plus an itemized Alberta RTA landlord inspection receipt.`,
    `- Extra Bathrooms (Flat-Rate Packages): +$${pricing.extraBathroomFeeCad} CAD per bathroom beyond the first.`,
    `- Hourly Custom Clean Option: $${pricing.hourly.ratePerCleanerCad}/hr per cleaner (${pricing.hourly.minHours}–${pricing.hourly.maxHours} hours, ${pricing.hourly.minCleaners}–${pricing.hourly.maxCleaners} cleaners) pre-tax CAD (${pricing.taxDisplayNote}).`,
    `- Optional A-La-Carte Add-Ons: ${addonSummary}.`,
    `- Tiered First-Clean Savings: ${promoEngine.tiers.map((t) => `${t.badge} on orders $${t.minSubtotalCad}+ CAD`).join('; ')}; named promo codes include welcome25 ($25 OFF First Clean on orders $175+ CAD), move50 ($50 OFF Move-Out Special on orders $240+ CAD), holiday50 ($50 OFF December Holiday Reset on orders $220+ CAD), and friend30 ($30 Referral Credit on orders $129+ CAD).`,
    '',
    '## Give $30, Get $30 Referral Program (Never Expires)',
    '- How It Works: Existing Edmonton clients share a personal referral link or code (such as ?ref=<CODE> or friend30) so a friend receives $30 CAD off their first clean on orders $129+ pre-tax, and the referring client earns a $30 CAD credit toward their next visit.',
    '- Never Expires & Never Penalizes Larger Bookings: Earned referral credits never expire, and if a referred booking qualifies for a larger automatic tier ($50 OFF at $300+ or $75 OFF at $480+), the higher discount is applied automatically.',
    '',
    '## Interactive 50-Point & 30-Point Checklists',
    `- Interactive Checklists Hub: ${buildCanonicalUrl('/checklist')} — room-by-room verification points covering our 50-Point Checklists (Move-Out Inspection & Deep Reset) and 30-Point Checklists (Recurring Eco-Maintenance & Airbnb Turnover), plus interactive Room X-Ray detail map and sample Alberta RTA Landlord Receipt.`,
    '- 50-Point Checklist Scope (Move-Out & Deep Reset): Baseboards, door frames, light switches, cabinet fronts and interiors, oven and fridge degreasing, range hood filter, shower glass hard-water descaling, tile grout edges, window tracks, and vent covers.',
    '- 30-Point Checklist Scope (Recurring & Airbnb Turnover): High-touch kitchen and bath sanitization, stainless polishing, floor HEPA vacuum and botanical damp mop, bed linen reset, welcome staging, and surface dusting.',
    '',
    '## B2B Partner Program, Mandatory STR Reports & Gift Certificates',
    `- B2B Partner Inquiry: ${buildCanonicalUrl('/airbnb-cleaning-edmonton')}#partner-inquiry — dedicated onboarding for Edmonton Realtors, Property Managers, Airbnb Superhosts, Small Offices, and Builders/Developers with priority 11:00 AM–3:00 PM turnover coordination and photo-verified lockbox handoffs.`,
    '- Mandatory STR Damage & Restock Photo Report: Every Airbnb and short-term rental turnover includes a mandatory timestamped photo report documenting guest damage, stained linens, missing items, and low consumable restock alerts before the next check-in.',
    '- Transparent Small-Office / Staging B2B Price Bands (from $380/mo): Published recurring small-office care and real estate listing-staging packages starting from $380/mo CAD pre-tax (+ 5% AB GST where applicable) with consolidated monthly invoicing and zero surprise hourly overages.',
    `- Gift Certificates: ${buildCanonicalUrl('/gift-a-clean')} — online gift certificate ordering starting at $50 CAD pre-tax (popular $150, $250, and $350 CAD tiers or custom amount) with email, SMS, or printable PDF delivery and $0 upfront deposit until confirmation.`,
    '',
    '## Greater Edmonton & Capital Region Neighbourhood Coverage',
    '- $0 Core Travel: Edmonton (all neighbourhoods, including Downtown, Oliver, Windermere, Terwillegar, and mature west-end communities), St. Albert, and core Sherwood Park.',
    '- $15 CAD Metro Ring Travel: Spruce Grove, Stony Plain, Leduc, Beaumont, Fort Saskatchewan, and rural Strathcona County.',
    '',
    '## Botanical Pet-Safe Policy & Surface-Safety Chemistry Standard',
    '- 100% Pet-Safe & Kid-Safe Botanical Formulas: Plant-derived eucalyptus surfactants, sealed HEPA filtration vacuums, and colour-coded microfibre cloths on every clean — zero chlorine bleach, zero ammonia fumes, and zero eco upcharges.',
    '- Surface-Safety Chemistry Rule: Acidic or DIY descaling agents such as vinegar, citric acid, or baking soda are safe ONLY on sealed ceramic/porcelain tile or chrome mesh; NEVER use vinegar or acids on marble, travertine, natural stone, quartz, hardwood, unsealed grout, or matte-black/brass fixtures; always spot-test an inconspicuous area first.',
    '',
    '## Approved Risk-Reversal & Trust Protocol',
    '- $0 Upfront Deposit: Reserve online or by SMS with $0 down; pay only after completion via Interac e-Transfer or credit card.',
    '- On-Site 50-Point Walkthrough Sign-Off: Inspect room-by-room with your lead specialist before payment, or receive a timestamped SMS Photo-Verified Report for lockbox, concierge, and vacant condo turnovers.',
    '- Official Itemized Move-Out Cleaning Receipt: Formatted for Edmonton landlords, property managers, and Alberta Residential Tenancies Act (RTA) move-out inspections.',
    '- Vetted Local Team: City of Edmonton licensed business with background-checked local specialists.',
    '',
    `## Canonical Indexable Pages (${INDEXABLE_ROUTES.length} Routes)`,
    canonicalLines,
    '',
  ].join('\n');
}

export const GET: APIRoute = () => {
  const body = renderLlmsTxt();

  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
