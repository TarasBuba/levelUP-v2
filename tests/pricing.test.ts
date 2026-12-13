import { describe, expect, it } from 'vitest';
import pricingRuntime from '../src/data/pricing_runtime.json';
import { buildSmsPrefillHref, calculateQuote } from '../src/lib/pricing';
import type { Frequency, ServiceId } from '../src/types/contracts';

describe('pricing.ts — Hybrid flat-rate & hourly quote engine', () => {
  it('uses slim pricing_runtime.json with zero FSA directory and zero competitorComparison arrays', () => {
    const runtimeRecord = pricingRuntime as Record<string, unknown>;
    const pricingRecord = pricingRuntime.pricing as Record<string, unknown>;
    expect(runtimeRecord).not.toHaveProperty('fsaDirectory');
    expect(runtimeRecord).not.toHaveProperty('adFunnels');
    expect(pricingRecord).not.toHaveProperty('competitorComparison');
    expect(pricingRecord).not.toHaveProperty('edmontonMarketBenchmarks');
    expect(pricingRuntime.pricing.packages.regular.baseByBedrooms['1']).toBe(139);
    expect(pricingRuntime.pricing.packages.deep_clean.baseByBedrooms['1']).toBe(219);
    expect(pricingRuntime.pricing.packages.move_out.baseByBedrooms['1']).toBe(245);
    expect(pricingRuntime.pricing.packages.airbnb.baseByBedrooms['1']).toBe(129);
  });

  it('computes flat-rate packages across 1–5 bedrooms, extra bathrooms, and clamped inputs', () => {
    const regular1 = calculateQuote({
      mode: 'flat_rate',
      service: 'regular',
      bedrooms: 1,
      bathrooms: 1,
    });
    expect(regular1.basePriceCad).toBe(139);
    expect(regular1.extraBathroomFeeCad).toBe(0);
    expect(regular1.subtotalBeforeDiscountsCad).toBe(139);
    expect(regular1.promo.appliedCode).toBe('none');
    expect(regular1.promo.discountCad).toBe(0);
    expect(regular1.finalPreTaxCad).toBe(139);
    expect(regular1.estimatedGstCad).toBe(6.95);
    expect(regular1.competitorMedianCad).toBe(0);
    expect(regular1.competitorSavingsCad).toBe(0);

    const regular2 = calculateQuote({
      mode: 'flat_rate',
      service: 'regular',
      bedrooms: 2,
      bathrooms: 1,
    });
    expect(regular2.basePriceCad).toBe(179);
    expect(regular2.subtotalBeforeDiscountsCad).toBe(179);
    expect(regular2.promo.appliedCode).toBe('tier_25');
    expect(regular2.promo.discountCad).toBe(25);
    expect(regular2.finalPreTaxCad).toBe(154);
    expect(regular2.estimatedGstCad).toBe(7.7);

    const regular1Referred = calculateQuote({
      mode: 'flat_rate',
      service: 'regular',
      bedrooms: 1,
      bathrooms: 1,
      promoQuery: '?ref=SARAH30',
    });
    expect(regular1Referred.basePriceCad).toBe(139);
    expect(regular1Referred.promo.appliedCode).toBe('friend30');
    expect(regular1Referred.promo.discountCad).toBe(30);
    expect(regular1Referred.promo.isUrlOverride).toBe(true);
    expect(regular1Referred.finalPreTaxCad).toBe(109);
    expect(regular1Referred.estimatedGstCad).toBe(5.45);

    const moveOut2Referred = calculateQuote({
      mode: 'flat_rate',
      service: 'move_out',
      bedrooms: 2,
      bathrooms: 1,
      promoQuery: '?ref=SARAH30',
    });
    expect(moveOut2Referred.basePriceCad).toBe(319);
    expect(moveOut2Referred.promo.appliedCode).toBe('tier_50');
    expect(moveOut2Referred.promo.discountCad).toBe(50);
    expect(moveOut2Referred.promo.isUrlOverride).toBe(false);
    expect(moveOut2Referred.finalPreTaxCad).toBe(269);

    const deep4 = calculateQuote({
      mode: 'flat_rate',
      service: 'deep_clean',
      bedrooms: 4,
      bathrooms: 4,
      postalCode: 'T8L',
    });
    expect(deep4.basePriceCad).toBe(425);
    expect(deep4.extraBathroomFeeCad).toBe(75);
    expect(deep4.travelFeeCad).toBe(0);
    expect(deep4.subtotalBeforeDiscountsCad).toBe(500);
    expect(deep4.promo.appliedCode).toBe('tier_75');
    expect(deep4.promo.discountCad).toBe(75);
    expect(deep4.finalPreTaxCad).toBe(425);
    expect(deep4.estimatedGstCad).toBe(21.25);

    const clampedLow = calculateQuote({
      mode: 'flat_rate',
      service: 'unknown_pkg' as ServiceId,
      bedrooms: -3,
      bathrooms: 0,
      frequency: 'unknown_freq' as Frequency,
    });
    expect(clampedLow.service).toBe('regular');
    expect(clampedLow.basePriceCad).toBe(139);
    expect(clampedLow.extraBathroomFeeCad).toBe(0);
    expect(clampedLow.frequencyDiscountPct).toBe(0);

    const clampedHigh = calculateQuote({
      mode: 'flat_rate',
      service: 'move_out',
      bedrooms: 12,
      bathrooms: 9,
      postalCode: 'T2P',
    });
    expect(clampedHigh.basePriceCad).toBe(595);
    expect(clampedHigh.extraBathroomFeeCad).toBe(100);
    expect(clampedHigh.travelFeeCad).toBe(0);
  });

  it('auto-includes Inside Oven, Fridge, and Cabinets FREE ($135 value) on Move-Out without double charging', () => {
    const omitted = calculateQuote({
      mode: 'flat_rate',
      service: 'move_out',
      bedrooms: 2,
      bathrooms: 2,
    });
    expect(omitted.includedFreeSavingsCad).toBe(135);
    expect(omitted.addonsTotalCad).toBe(0);
    expect(omitted.addonsDetail).toHaveLength(3);
    expect(omitted.addonsDetail.every((a) => a.includedFree && a.chargedPriceCad === 0)).toBe(true);

    const explicitWithWindows = calculateQuote({
      mode: 'flat_rate',
      service: 'move_out',
      bedrooms: 2,
      bathrooms: 2,
      addons: [
        'inside_oven',
        'inside_fridge',
        'inside_cabinets',
        'interior_windows',
        'inside_oven',
        'not_an_addon' as never,
      ],
    });
    expect(explicitWithWindows.includedFreeSavingsCad).toBe(135);
    expect(explicitWithWindows.addonsTotalCad).toBe(50);
    expect(explicitWithWindows.addonsDetail).toHaveLength(4);

    const moveOutWeekly = calculateQuote({
      mode: 'flat_rate',
      service: 'move_out',
      bedrooms: 2,
      bathrooms: 1,
      frequency: 'weekly',
    });
    expect(moveOutWeekly.frequencyDiscountPct).toBe(0);
    expect(moveOutWeekly.frequencyDiscountCad).toBe(0);
  });

  it('computes hourly mode ($48/hr, clamped 3..10h and 1..3 cleaners) and Airbnb package cleanly', () => {
    const hourlyDefault = calculateQuote({
      mode: 'hourly',
      service: 'hourly',
      hours: 1,
      cleaners: 0,
    });
    expect(hourlyDefault.mode).toBe('hourly');
    expect(hourlyDefault.basePriceCad).toBe(144);
    expect(hourlyDefault.competitorMedianCad).toBe(0);
    expect(hourlyDefault.competitorSavingsCad).toBe(0);

    const hourlyMax = calculateQuote({
      mode: 'flat_rate',
      service: 'hourly',
      hours: 25,
      cleaners: 8,
      frequency: 'biweekly',
    });
    expect(hourlyMax.mode).toBe('hourly');
    expect(hourlyMax.basePriceCad).toBe(1440);
    expect(hourlyMax.frequencyDiscountPct).toBe(10);
    expect(hourlyMax.frequencyDiscountCad).toBe(144);
    expect(hourlyMax.competitorMedianCad).toBe(0);

    const airbnb2 = calculateQuote({
      mode: 'flat_rate',
      service: 'airbnb',
      bedrooms: 2,
      bathrooms: 1,
      addons: ['heavy_pet_hair', 'basement_suite'],
    });
    expect(airbnb2.basePriceCad).toBe(169);
    expect(airbnb2.addonsTotalCad).toBe(100);
    expect(airbnb2.competitorMedianCad).toBe(0);
    expect(airbnb2.competitorSavingsCad).toBe(0);
  });

  it('applies recurring discounts (weekly 15%, biweekly 10%, monthly 5%) and enforces $95 minimum floor', () => {
    const baseInput = {
      mode: 'flat_rate' as const,
      service: 'regular' as const,
      bedrooms: 3,
      bathrooms: 1,
    };

    const weekly = calculateQuote({ ...baseInput, frequency: 'weekly' });
    expect(weekly.frequencyDiscountPct).toBe(15);
    expect(weekly.frequencyDiscountCad).toBe(34);

    const biweekly = calculateQuote({ ...baseInput, frequency: 'biweekly' });
    expect(biweekly.frequencyDiscountPct).toBe(10);
    expect(biweekly.frequencyDiscountCad).toBe(23);

    const monthly = calculateQuote({ ...baseInput, frequency: 'monthly' });
    expect(monthly.frequencyDiscountPct).toBe(5);
    expect(monthly.frequencyDiscountCad).toBe(11);

    const floorClamped = calculateQuote({
      mode: 'flat_rate',
      service: 'airbnb',
      bedrooms: 1,
      bathrooms: 1,
      frequency: 'weekly',
      promoQuery: 'friend30',
    });
    expect(floorClamped.subtotalBeforeDiscountsCad).toBe(129);
    expect(floorClamped.frequencyDiscountCad).toBe(19);
    expect(floorClamped.promo.discountCad).toBe(15);
    expect(floorClamped.finalPreTaxCad).toBe(95);
    expect(floorClamped.estimatedGstCad).toBe(4.75);
  });

  it('builds 1-tap pre-filled SMS href with postal code, area label, or minimal defaults', () => {
    const quote = calculateQuote({
      mode: 'flat_rate',
      service: 'move_out',
      bedrooms: 2,
      bathrooms: 2,
      postalCode: 'T6W',
      promoQuery: '50',
    });

    const fullHref = buildSmsPrefillHref(quote, 't6w', 'Jordan Taylor');
    expect(fullHref.startsWith('sms:+17807101503?&body=')).toBe(true);
    const decodedFull = decodeURIComponent(fullHref.split('body=')[1]);
    expect(decodedFull).toContain("I'm Jordan Taylor");
    expect(decodedFull).toContain('in T6W');
    expect(decodedFull).toContain('+ 5% AB GST where applicable');
    expect(decodedFull).toContain('(includes $50 promo)');

    const sixCharHref = buildSmsPrefillHref(quote, 't6w1a2', 'Jordan');
    expect(decodeURIComponent(sixCharHref.split('body=')[1])).toContain('in T6W 1A2');

    const cityHref = buildSmsPrefillHref(quote, 'Edmonton', 'Jordan');
    expect(decodeURIComponent(cityHref.split('body=')[1])).toContain('in Edmonton');

    const noPromoQuote = {
      ...quote,
      promo: { ...quote.promo, discountCad: 0 },
    };
    const minimalHref = buildSmsPrefillHref(noPromoQuote);
    const decodedMinimal = decodeURIComponent(minimalHref.split('body=')[1]);
    expect(decodedMinimal).toContain("Hi LevelUp Cleaning! I'd like to book Move-Out / Move-In Inspection Clean.");
    expect(decodedMinimal).not.toContain('includes $');
  });
});
