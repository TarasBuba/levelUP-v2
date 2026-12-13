import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FORBIDDEN_CLAIM_PATTERNS,
  scanForbiddenClaims,
  validateSurfaceSafetyCompliance,
} from '../src/lib/guardrails';
import {
  INDEXABLE_ROUTES,
  NOINDEX_FUNNEL_ROUTES,
  NOINDEX_ROUTES,
  SITE_ORIGIN,
  buildCanonicalUrl,
  buildJsonLdGraph,
  resolveOgImageUrl,
} from '../src/lib/seo';
import { renderLlmsTxt, GET as getLlmsTxt } from '../src/pages/llms.txt';
import { GET as getSitemapXml } from '../src/pages/sitemap.xml';
import { scanCommentsInProject } from '../scripts/strip-comments.mjs';
import strategy from '../src/data/strategy.json';
import siteContext from '../src/data/site_context_lock.json';
import siteCopy from '../src/data/site_copy.json';
import mediaManifest from '../src/data/media_manifest.json';

describe('guardrails.ts — Zero-tolerance forbidden claims & surface-safety rules', () => {
  it('detects all 11 forbidden patterns individually and passes approved LevelUp copy', () => {
    expect(FORBIDDEN_CLAIM_PATTERNS).toHaveLength(11);
    expect(scanForbiddenClaims('')).toEqual([]);

    const forbiddenSamples: Array<[string, string]> = [
      ['Backed by $2,000,000 coverage', '$2,000,000'],
      ['Full $2M liability protection', '$2M'],
      ['Fully insured Edmonton cleaners', 'insured'],
      ['Commercial liability insurance included', 'insurance'],
      ['Licensed and bonded crew', 'bonded'],
      ['Active WCB coverage in Alberta', 'WCB'],
      ["Covered by Workers' Compensation Board", "Workers' Compensation"],
      ['24-hour free re-clean promise', 'free re-clean'],
      ['Backed by our re-clean guarantee', 're-clean guarantee'],
      ['Complimentary touch-up guarantee', 'touch-up guarantee'],
      ['Call (780) 555-LVL1 today', '555-LVL1'],
    ];

    for (const [sample, expectedLabel] of forbiddenSamples) {
      expect(scanForbiddenClaims(sample)).toContain(expectedLabel);
    }

    const approvedCopy =
      'LevelUp Cleaning Edmonton (+1 (780) 710-1503): $0 Upfront Deposit, 50-Point Walkthrough Sign-Off, City of Edmonton Licensed, Background-Checked Local Specialists, 100% Pet-Safe Botanical Formulas.';
    expect(scanForbiddenClaims(approvedCopy)).toEqual([]);
  });

  it('enforces complete surface-safety disclaimers whenever DIY chemistry triggers appear', () => {
    expect(validateSurfaceSafetyCompliance('')).toEqual({ valid: true });
    expect(
      validateSurfaceSafetyCompliance(
        'We wipe quartz counters with pH-neutral botanical surfactants.',
      ),
    ).toEqual({ valid: true });

    for (const trigger of ['vinegar', 'citric acid', 'baking soda', 'descaling']) {
      const unsafe = validateSurfaceSafetyCompliance(`Use ${trigger} on your bathroom tiles.`);
      expect(unsafe.valid).toBe(false);
      expect(unsafe.reason).toContain('Surface-safety disclaimer incomplete');
    }

    const compliant =
      'DIY vinegar or citric acid descaling is safe ONLY on sealed ceramic or porcelain tile or chrome mesh; NEVER apply vinegar or acids on marble, travertine, natural stone, quartz, hardwood, unsealed grout, or matte-black/brass fixtures; always spot-test an inconspicuous area first.';
    expect(validateSurfaceSafetyCompliance(compliant)).toEqual({ valid: true });
  });
});

describe('seo.ts, llms.txt, sitemap.xml, zero-comment policy, and JSON data integrity', () => {
  it('maintains 18 indexable routes and 3 noindex routes with normalized canonical URLs', () => {
    expect(SITE_ORIGIN).toBe('https://levelupcleaning.ca');
    expect(INDEXABLE_ROUTES).toHaveLength(18);
    expect(INDEXABLE_ROUTES).toContain('/pricing');
    expect(INDEXABLE_ROUTES).toContain('/checklist');
    expect(NOINDEX_FUNNEL_ROUTES).toEqual(['/lp/move-out', '/lp/deep-reset', '/lp/pet-safe']);
    expect(NOINDEX_ROUTES).toHaveLength(3);
    expect(NOINDEX_ROUTES).toEqual(['/lp/move-out', '/lp/deep-reset', '/lp/pet-safe']);

    for (const blocked of NOINDEX_ROUTES) {
      expect(INDEXABLE_ROUTES).not.toContain(blocked);
    }

    expect(buildCanonicalUrl('/')).toBe('https://levelupcleaning.ca/');
    expect(buildCanonicalUrl('')).toBe('https://levelupcleaning.ca/');
    expect(buildCanonicalUrl('move-out-cleaning-edmonton/')).toBe(
      'https://levelupcleaning.ca/move-out-cleaning-edmonton',
    );
    expect(buildCanonicalUrl('/guides//edmonton-winter-salt-floor-safety/?promo=50#top')).toBe(
      'https://levelupcleaning.ca/guides/edmonton-winter-salt-floor-safety',
    );
    expect(buildCanonicalUrl('https://levelupcleaning.ca/privacy/')).toBe(
      'https://levelupcleaning.ca/privacy',
    );
    expect(buildCanonicalUrl('https://[invalid-url')).toBe('https://levelupcleaning.ca/');

    expect(resolveOgImageUrl()).toBe(
      'https://levelupcleaning.ca/media/photos/hero-kitchen-1024w.webp',
    );
    expect(resolveOgImageUrl('media/logo-badge.png')).toBe(
      'https://levelupcleaning.ca/media/logo-badge.png',
    );
    expect(resolveOgImageUrl('https://cdn.levelupcleaning.ca/og.webp')).toBe(
      'https://cdn.levelupcleaning.ca/og.webp',
    );
  });

  it('builds Schema.org @graph with Service, OfferCatalog, ItemList, FAQPage, and BreadcrumbList', () => {
    const fullGraph = buildJsonLdGraph({
      title: 'House Cleaning Prices & Checklist Edmonton | LevelUp Cleaning',
      description: 'Transparent pre-tax CAD pricing and 50-point checklist in Edmonton.',
      canonicalPath: '/pricing',
      serviceSchema: {
        name: 'Move-Out / Move-In Inspection Clean',
        description: 'Includes inside oven, fridge, and cabinets FREE.',
        lowPriceCad: 245,
        highPriceCad: 595,
      },
      offerCatalogSchema: {
        name: 'LevelUp Cleaning Edmonton Pre-Tax CAD Pricing Catalog',
        description: 'Flat-rate packages and $48/hr custom cleaning in Edmonton.',
        items: [
          {
            name: 'Move-Out Clean',
            description: 'Includes oven, fridge, and cabinets FREE.',
            priceCad: 245,
            urlPath: '/move-out-cleaning-edmonton',
          },
          {
            name: 'Hourly Custom Clean',
            description: '$48/hr per specialist.',
            priceCad: 48,
            urlPath: '/pricing',
          },
        ],
      },
      checklistItemListSchema: {
        name: '50-Point Move-Out Cleaning Checklist',
        items: ['Degrease oven cavity and racks', 'Sanitize inside fridge shelves'],
      },
      faqs: [
        {
          question: 'Are inside oven, fridge, and cabinets included?',
          answer: 'Yes, all three are included FREE ($135 value).',
        },
      ],
      breadcrumbs: [
        { name: 'Home', path: '/' },
        { name: 'Pricing', path: '/pricing' },
      ],
    });

    expect(fullGraph['@context']).toBe('https://schema.org');
    const nodes = fullGraph['@graph'] as Array<Record<string, unknown>>;
    const types = nodes.map((n) => n['@type']);
    expect(types).toEqual([
      'CleaningService',
      'WebSite',
      'WebPage',
      'Service',
      'OfferCatalog',
      'ItemList',
      'FAQPage',
      'BreadcrumbList',
    ]);

    const cleaningServiceNode = nodes.find((n) => n['@type'] === 'CleaningService');
    const sameAs = cleaningServiceNode?.sameAs as string[];
    expect(Array.isArray(sameAs)).toBe(true);
    expect(sameAs).toEqual([
      siteContext.brand.instagramUrl,
      siteContext.brand.facebookUrl,
    ]);
    for (const url of sameAs) {
      expect(url).toMatch(/^https:\/\/www\.(instagram|facebook)\.com\/[a-z0-9._-]+\/$/i);
      expect(url).not.toContain('/search/');
    }

    const catalogNode = nodes.find((n) => n['@type'] === 'OfferCatalog');
    expect(catalogNode?.['@id']).toBe('https://levelupcleaning.ca/pricing#offer-catalog');
    expect(Array.isArray(catalogNode?.itemListElement)).toBe(true);
    expect((catalogNode?.itemListElement as unknown[]).length).toBe(2);

    const itemListNode = nodes.find((n) => n['@type'] === 'ItemList');
    expect(itemListNode?.['@id']).toBe('https://levelupcleaning.ca/pricing#checklist');
    expect(itemListNode?.numberOfItems).toBe(2);

    expect(scanForbiddenClaims(JSON.stringify(fullGraph))).toEqual([]);

    const minimalGraph = buildJsonLdGraph({
      title: 'Privacy Policy',
      description: 'Alberta PIPA and CASL privacy notice.',
      canonicalPath: '/privacy',
    });
    expect((minimalGraph['@graph'] as unknown[]).length).toBe(3);
  });

  it('verifies llms.txt, sitemap.xml, strategy.json, site_copy.json, and media_manifest.json', async () => {
    const llmsText = renderLlmsTxt();
    expect(llmsText).toContain('+1 (780) 710-1503');
    expect(llmsText).toContain('hello@levelupcleaning.ca');
    expect(llmsText).toContain('$129–$595');
    expect(llmsText).toContain('https://levelupcleaning.ca/pricing');
    expect(llmsText).toContain('https://levelupcleaning.ca/checklist');
    expect(llmsText).toContain('https://levelupcleaning.ca/airbnb-cleaning-edmonton#partner-inquiry');
    expect(llmsText).toContain('https://levelupcleaning.ca/gift-a-clean');
    expect(llmsText).not.toContain('Booking Calendar');
    expect(llmsText).toContain('Canonical Indexable Pages (18 Routes)');
    expect(scanForbiddenClaims(llmsText)).toEqual([]);
    expect(validateSurfaceSafetyCompliance(llmsText)).toEqual({ valid: true });
    expect(llmsText).not.toMatch(/\bT[4-9][A-Z]\b/);
    expect(llmsText).not.toMatch(/\bFSAs?\b/);
    expect(llmsText).not.toMatch(/Edmonton median/i);
    expect(llmsText).not.toMatch(/surveyed local companies/i);

    const llmsRes = await getLlmsTxt({} as never);
    expect(llmsRes.status).toBe(200);
    expect(await llmsRes.text()).toBe(llmsText);

    const sitemapRes = await getSitemapXml({} as never);
    expect(sitemapRes.status).toBe(200);
    const sitemapXml = await sitemapRes.text();
    const locMatches = [...sitemapXml.matchAll(/<loc>(.*?)<\/loc>/g)];
    expect(locMatches).toHaveLength(18);
    for (const route of INDEXABLE_ROUTES) {
      expect(sitemapXml).toContain(`<loc>${buildCanonicalUrl(route)}</loc>`);
    }
    for (const blocked of NOINDEX_ROUTES) {
      expect(sitemapXml).not.toContain(blocked);
    }

    expect(scanForbiddenClaims(JSON.stringify(strategy))).toEqual([]);
    expect(scanForbiddenClaims(JSON.stringify(siteCopy))).toEqual([]);
    expect(scanForbiddenClaims(JSON.stringify(mediaManifest))).toEqual([]);

    const { guardrails: lockGuardrails, ...siteContextPublic } = siteContext;
    expect(scanForbiddenClaims(JSON.stringify(siteContextPublic))).toEqual([]);
    expect(
      scanForbiddenClaims(
        JSON.stringify({
          approvedTrustPillars: lockGuardrails.approvedTrustPillars,
          surfaceSafetyRule: lockGuardrails.surfaceSafetyRule,
          taxDisplayRule: lockGuardrails.taxDisplayRule,
        }),
      ),
    ).toEqual([]);

    expect('competitorComparison' in strategy.pricing).toBe(false);
    expect(JSON.stringify(strategy)).not.toContain('competitorComparison');

    expect('authorizedAdminIds' in siteContext.telegramIntegration).toBe(false);
    expect(JSON.stringify(siteContext)).not.toContain('633982504');
    expect(JSON.stringify(siteContext)).not.toContain('332623386');
    expect(siteContext.telegramIntegration.defaultWeeklyOpenSlots).toBe(3);
    expect(siteContext.telegramIntegration.setupNote).toContain('TELEGRAM_CHAT_ID');

    expect(strategy.pricing.hourly).toEqual(siteContext.pricingModel.hourly);
    expect(strategy.pricing.packages).toEqual(siteContext.pricingModel.packages);
    expect(strategy.pricing.addons).toEqual(siteContext.pricingModel.addons);
    expect(strategy.pricing.minimumFloorCad).toBe(siteContext.pricingModel.minimumFloorCad);
    expect(strategy.pricing.extraBathroomFeeCad).toBe(siteContext.pricingModel.extraBathroomFeeCad);
    expect(strategy.promoEngine.tiers).toEqual(siteContext.pricingModel.promoEngine.tiers);
    expect(strategy.promoEngine.presets).toEqual(siteContext.pricingModel.promoEngine.namedPresets);

    expect(strategy.pricing.packages.regular.baseByBedrooms['1']).toBe(139);
    expect(strategy.pricing.packages.deep_clean.baseByBedrooms['1']).toBe(219);
    expect(strategy.pricing.packages.move_out.baseByBedrooms['1']).toBe(245);
    expect(strategy.pricing.packages.airbnb.baseByBedrooms['1']).toBe(129);
    expect(strategy.pricing.hourly.ratePerCleanerCad).toBe(48);
    expect(strategy.promoEngine.tiers[0].minSubtotalCad).toBe(175);
    expect(strategy.adFunnels['move-out'].metaCapiEvents.ViewContent.customData.value).toBe(319);
    expect(strategy.adFunnels['deep-reset'].metaCapiEvents.ViewContent.customData.value).toBe(299);
    expect(strategy.adFunnels['pet-safe'].metaCapiEvents.ViewContent.customData.value).toBe(225);

    const rootSiteLockPath = resolve(__dirname, '../../data/site_context_lock.json');
    if (existsSync(rootSiteLockPath)) {
      const rootLock = JSON.parse(readFileSync(rootSiteLockPath, 'utf8'));
      expect(rootLock.version).toBe(siteContext.version);
      expect(rootLock.brand).toEqual(siteContext.brand);
      expect(rootLock.pricingModel).toEqual(siteContext.pricingModel);
      expect(rootLock.telegramIntegration).toEqual(siteContext.telegramIntegration);
      expect('authorizedAdminIds' in rootLock.telegramIntegration).toBe(false);
    }

    const rootBrandPath = resolve(__dirname, '../../data/brand.json');
    if (existsSync(rootBrandPath)) {
      const rootBrandRaw = readFileSync(rootBrandPath, 'utf8');
      expect(scanForbiddenClaims(rootBrandRaw)).toEqual([]);
      const rootBrand = JSON.parse(rootBrandRaw);
      expect(rootBrand.hourly_rate_cad).toBe(48);
      const serviceById = Object.fromEntries(
        rootBrand.services.map((svc: { id: string }) => [svc.id, svc]),
      );
      expect(serviceById.regular.recommended_launch_price['1bd']).toBe(139);
      expect(serviceById.deep_clean.recommended_launch_price['1bd']).toBe(219);
      expect(serviceById.move_out.recommended_launch_price['1bd_condo']).toBe(245);
      expect(serviceById.airbnb.recommended_launch_price['1bd_unit']).toBe(129);
    }

    const competitorFreeSections = [
      siteCopy.areaHubs,
      siteCopy.services,
      siteCopy.home.faqs,
      siteCopy.areaHubs.map((hub) => hub.faqs),
      Object.values(siteCopy.services).map((service) => service.faqs),
    ];
    for (const section of competitorFreeSections) {
      const serialized = JSON.stringify(section);
      expect(serialized).not.toMatch(/\bT[4-9][A-Z]\b/);
      expect(serialized).not.toMatch(/Edmonton median/i);
      expect(serialized).not.toMatch(/30 Greater Edmonton cleaning companies/i);
    }

    const countChecklistPoints = (rooms: {
      kitchen: string[];
      bathrooms: string[];
      bedroomsAndLiving: string[];
      specialExtras: string[];
    }): number =>
      rooms.kitchen.length +
      rooms.bathrooms.length +
      rooms.bedroomsAndLiving.length +
      rooms.specialExtras.length;

    expect(countChecklistPoints(siteCopy.services.move_out.checklistByRoom)).toBe(50);
    expect(countChecklistPoints(siteCopy.services.deep_clean.checklistByRoom)).toBe(50);
    expect(countChecklistPoints(siteCopy.services.regular.checklistByRoom)).toBe(30);
    expect(countChecklistPoints(siteCopy.services.airbnb.checklistByRoom)).toBe(30);

    for (const guide of siteCopy.guides) {
      const check = validateSurfaceSafetyCompliance(guide.surfaceSafetyWarning);
      expect(check).toEqual({ valid: true });
    }

    const publicRoot = resolve(__dirname, '../public');
    for (const brandAsset of Object.values(mediaManifest.brandAssets)) {
      expect(existsSync(resolve(publicRoot, `.${brandAsset.path}`))).toBe(true);
    }
    for (const photo of Object.values(mediaManifest.photos)) {
      expect(existsSync(resolve(publicRoot, `.${photo.fallback.path}`))).toBe(true);
      for (const variant of Object.values(photo.variants)) {
        expect(existsSync(resolve(publicRoot, `.${variant.avif.path}`))).toBe(true);
        expect(existsSync(resolve(publicRoot, `.${variant.webp.path}`))).toBe(true);
      }
    }
    for (const vid of Object.values(mediaManifest.videos)) {
      expect(existsSync(resolve(publicRoot, `.${vid.mp4.path}`))).toBe(true);
      expect(existsSync(resolve(publicRoot, `.${vid.poster.avif.path}`))).toBe(true);
      expect(existsSync(resolve(publicRoot, `.${vid.poster.webp.path}`))).toBe(true);
    }
  });

  it('enforces zero comments across all website source and config files', () => {
    const violations = scanCommentsInProject(resolve(__dirname, '..'));
    expect(violations).toEqual([]);
  });
});
