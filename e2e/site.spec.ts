import { expect, test } from '@playwright/test';

test.describe('LevelUp Cleaning Edmonton — Production E2E Verification', () => {
  test('Homepage modest layout, Instant Calculator preferred timing & 200 submit (zero postal search & zero live calendar)', async ({
    page,
  }) => {
    let leadPostCalls = 0;
    const firstLeadPayloads: Array<Record<string, unknown>> = [];

    await page.route('**/api/lead', async (route) => {
      if (route.request().method() === 'POST') {
        leadPostCalls += 1;
        const body = route.request().postDataJSON() as Record<string, unknown>;
        firstLeadPayloads.push(body);
        await route.fulfill({
          status: 200,
          contentType: 'application/json; charset=utf-8',
          body: JSON.stringify({
            ok: true,
            leadId: 'LU-CLEAN26',
            finalPreTaxCad: 384,
            areaName: 'Edmonton Central',
            smsPrefillHref: `sms:+17807101503?&body=${encodeURIComponent(
              `Hi LevelUp Cleaning! I'm ${String(body.name || '')} booking ${String(body.preferredDate || 'flexible')}.`,
            )}`,
            telegramDispatched: true,
            capiDispatched: true,
            mode: 'live',
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto('/');

    const stripBox = await page.locator('[data-seasonal-strip]').boundingBox();
    expect(stripBox?.height ?? 99).toBeLessThanOrEqual(36);
    await expect(page.locator('header nav a', { hasText: 'Partners' })).toBeVisible();
    await expect(page.locator('#partner-desk')).toBeVisible();

    await expect(page.locator('[data-hero-postal-form]')).toHaveCount(0);
    await expect(page.locator('[data-postal-input]')).toHaveCount(0);
    await expect(page.locator('.rounded-3xl')).toHaveCount(0);
    await expect(page.locator('.rounded-2xl')).toHaveCount(0);
    await expect(page.locator('[data-booking-calendar]')).toHaveCount(0);
    await expect(page.locator('[data-quote-savings-pill]')).toHaveCount(0);
    await expect(page.locator('[data-inspector-competitor]')).toHaveCount(0);

    const calc = page.locator('[data-calculator-root]');
    await calc.locator('[data-bed-btn="3"]').click();
    await expect(calc.locator('[data-quote-final]')).toHaveText('$384');
    await calc.locator('[data-name-input]').fill('Jordan Taylor');
    await calc.locator('[data-phone-input]').fill('(780) 710-1503');
    await calc.locator('[data-date-input]').fill('Friday morning');
    await calc.locator('[data-casl-checkbox]').check();

    await calc.locator('[data-submit-btn]').click();

    expect(leadPostCalls).toBe(1);
    expect(typeof firstLeadPayloads[0]?.formStartedAtMs).toBe('number');
    expect(Number(firstLeadPayloads[0]?.formStartedAtMs)).toBeGreaterThan(0);
    await expect(calc.locator('[data-form-error]')).toBeHidden();
    await expect(calc.locator('[data-form-success]')).toBeVisible();
    await expect(calc.locator('[data-success-detail]')).toContainText('LU-CLEAN26');
    await expect(calc.locator('[data-success-detail]')).toContainText('Friday morning');
    await expect(calc.locator('[data-success-sms]')).toHaveAttribute(
      'href',
      /^sms:\+17807101503\?&body=/,
    );
  });

  test('Calculator Move-Out FREE $135 bundle, Hourly $48/hr, and CASL checkbox block on /', async ({
    page,
  }) => {
    let leadPostCalls = 0;

    await page.route('**/api/lead', async (route) => {
      if (route.request().method() === 'POST') {
        leadPostCalls += 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json; charset=utf-8',
          body: JSON.stringify({
            ok: true,
            leadId: 'LU-E2E98765',
            finalPreTaxCad: 167,
            areaName: 'Windermere',
            smsPrefillHref: 'sms:+17807101503?&body=Hi',
            telegramDispatched: true,
            capiDispatched: true,
            mode: 'live',
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto('/');

    const calc = page.locator('[data-calculator-root]');

    await calc.locator('[data-service-btn="deep_clean"]').click();
    await expect(calc.locator('[data-addon-price-pill="inside_oven"]')).toHaveText('+$45');

    await calc.locator('[data-service-btn="move_out"]').click();
    for (const freeAddon of ['inside_oven', 'inside_fridge', 'inside_cabinets']) {
      await expect(calc.locator(`[data-addon-price-pill="${freeAddon}"]`)).toHaveText(
        'Included FREE',
      );
      await expect(calc.locator(`[data-addon-checkbox="${freeAddon}"]`)).toBeChecked();
      await expect(calc.locator(`[data-addon-checkbox="${freeAddon}"]`)).toBeDisabled();
    }
    await expect(calc.locator('[data-moveout-free-banner]')).toBeVisible();

    await calc.locator('[data-mode-btn="hourly"]').click();
    await expect(calc.locator('[data-hourly-panel]')).toBeVisible();
    await expect(calc.locator('[data-hourly-panel]')).toContainText('$48/hr');
    await expect(calc.locator('[data-line-service-label]')).toContainText('($48/hr)');
    await expect(calc.locator('[data-line-base-price]')).toHaveText('$192');

    await calc.locator('[data-name-input]').fill('Jordan Taylor');
    await calc.locator('[data-phone-input]').fill('(780) 710-1503');
    await expect(calc.locator('[data-casl-checkbox]')).not.toBeChecked();

    await calc.locator('[data-submit-btn]').click();
    expect(leadPostCalls).toBe(0);
    await expect(calc.locator('[data-form-error]')).toBeVisible();
    await expect(calc.locator('[data-form-error]')).toContainText('CASL SMS consent is required');
    await expect(calc.locator('[data-form-success]')).toBeHidden();

    await calc.locator('[data-casl-checkbox]').check();
    await calc.locator('[data-submit-btn]').click();
    expect(leadPostCalls).toBe(1);
    await expect(calc.locator('[data-form-success]')).toBeVisible();
  });

  test('Room X-Ray & Furry Supervisors lazy .mp4 facade on /', async ({ page }) => {
    const mp4Requests: string[] = [];
    page.on('request', (req) => {
      if (req.url().endsWith('.mp4')) {
        mp4Requests.push(req.url());
      }
    });

    await page.goto('/');

    const xray = page.locator('[data-xray-widget]');
    await expect(xray).toBeVisible();
    await expect(page.locator('[data-inspector-competitor]')).toHaveCount(0);
    await expect(page.locator('[data-quote-savings-pill]')).toHaveCount(0);

    const secondKitchenPin = xray.locator('[data-xray-pin="kitchen"]').nth(1);
    const kLabel = await secondKitchenPin.getAttribute('data-spot-label');
    await secondKitchenPin.click();
    await expect(xray.locator('[data-inspector-index]')).toHaveText('02');
    await expect(xray.locator('[data-inspector-label]')).toHaveText(kLabel!);
    await xray.locator('[data-xray-next]').click();
    await expect(xray.locator('[data-inspector-index]')).toHaveText('03');

    const bathTab = xray.locator('[data-xray-room-btn="bathroom"]');
    await bathTab.click();
    await expect(bathTab).toHaveAttribute('aria-selected', 'true');
    const secondBathPin = xray.locator('[data-xray-pin="bathroom"]').nth(1);
    const bLabel = await secondBathPin.getAttribute('data-spot-label');
    await secondBathPin.click();
    await expect(xray.locator('[data-inspector-label]')).toHaveText(bLabel!);

    const firstFacade = page.locator('[data-video-facade]').first();
    await firstFacade.scrollIntoViewIfNeeded();
    const video = firstFacade.locator('[data-facade-video]');
    const poster = firstFacade.locator('[data-facade-poster]');
    const playBtn = firstFacade.locator('[data-facade-play]');
    const expectedMp4 = await firstFacade.getAttribute('data-mp4-src');

    await expect(video).toHaveAttribute('preload', 'none');
    await expect(video).toBeHidden();
    expect(await video.getAttribute('src')).toBeNull();
    await expect(poster).toBeVisible();
    expect(mp4Requests).toHaveLength(0);

    await playBtn.click();
    await expect(poster).toBeHidden();
    await expect(video).toBeVisible();
    await expect(video).toHaveAttribute('src', expectedMp4!);
  });

  test('Visible body text has zero competitor median strings and zero FSA codes on /, /pricing, and /areas/central-edmonton-condos', async ({
    page,
  }) => {
    for (const route of ['/', '/pricing', '/areas/central-edmonton-condos']) {
      await page.goto(route);
      const bodyText = await page.locator('body').innerText();
      expect(bodyText, route).not.toMatch(/Edmonton Median/i);
      expect(bodyText, route).not.toMatch(/30-company median/i);
      expect(bodyText, route).not.toMatch(/\bT[4-9][A-Z]\b/);
      expect(bodyText, route).not.toMatch(/\bFSAs?\b/);
    }
  });

  test('Ad funnel /lp/move-out?promo=50 and ?promo=100: dynamic headline sync, noindex meta, and zero nav exit links', async ({
    page,
  }) => {
    await page.goto('/lp/move-out?promo=50');

    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/i);
    await expect(page.locator('h1[data-promo-template]')).toContainText('$50 OFF');
    await expect(page.locator('a[data-promo-template]')).toContainText('$50 OFF');
    await expect(page.locator('[data-promo-badge]')).toContainText('$50 OFF');
    await expect(page.locator('nav')).toHaveCount(0);

    const headerLinks50 = await page
      .locator('header a')
      .evaluateAll((anchors) => anchors.map((a) => a.getAttribute('href') || ''));
    for (const href of headerLinks50) {
      expect(href.startsWith('#')).toBe(true);
    }

    await page.goto('/lp/move-out?promo=100');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/i);
    await expect(page.locator('h1[data-promo-template]')).toContainText('$100 OFF');
    await expect(page.locator('a[data-promo-template]')).toContainText('$100 OFF');
    await expect(page.locator('[data-promo-badge]')).toContainText('$100 OFF');
    await expect(page.locator('[data-quote-promo-badge]')).toContainText('$100 OFF');
    await expect(page.locator('nav')).toHaveCount(0);
  });

  test('New /pricing, /checklist, B2BPartnerForm, GiftOrderForm, and mobile 390x844 overflow checks', async ({
    page,
  }) => {
    await page.goto('/pricing');
    await expect(
      page.getByRole('heading', { level: 1, name: /Transparent Edmonton House Cleaning Prices/i }),
    ).toBeVisible();
    await expect(page.locator('table').first()).toContainText('$245');
    await expect(page.locator('table').first()).toContainText('$595');
    await expect(page.locator('table').first()).toContainText('$139');
    await expect(page.locator('table').first()).toContainText('$219');
    await expect(page.locator('table').first()).toContainText('$129');
    await expect(page.locator('body')).toContainText('$48/hr');
    const pricingLd = await page.locator('script[type="application/ld+json"]').first().textContent();
    expect(pricingLd).toContain('"OfferCatalog"');

    await page.goto('/checklist');
    await expect(
      page.getByRole('heading', { level: 1, name: /Interactive Edmonton Cleaning Checklist/i }),
    ).toBeVisible();
    const checklistLd = await page
      .locator('script[type="application/ld+json"]')
      .first()
      .textContent();
    expect(checklistLd).toContain('"ItemList"');
    await expect(
      page.locator('[data-pkg-panel="move_out"] [data-checklist-total-badge]'),
    ).toHaveText('50 Verified Inspection Points');

    await page.locator('[data-pkg-tab="deep_clean"]').click();
    await expect(page.locator('[data-pkg-tab="deep_clean"]')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('[data-pkg-panel="deep_clean"]')).toBeVisible();
    await expect(page.locator('[data-pkg-panel="move_out"]')).toBeHidden();
    await expect(
      page.locator('[data-pkg-panel="deep_clean"] [data-checklist-total-badge]'),
    ).toHaveText('50 Verified Inspection Points');

    await page.locator('[data-pkg-tab="regular"]').click();
    await expect(page.locator('[data-pkg-panel="regular"]')).toBeVisible();
    await expect(
      page.locator('[data-pkg-panel="regular"] [data-checklist-total-badge]'),
    ).toHaveText('30 Verified Scope Points');

    await page.locator('[data-pkg-tab="airbnb"]').click();
    await expect(page.locator('[data-pkg-panel="airbnb"]')).toBeVisible();
    await expect(
      page.locator('[data-pkg-panel="airbnb"] [data-checklist-total-badge]'),
    ).toHaveText('30 Verified Scope Points');

    const capturedLeadBodies: Array<Record<string, unknown>> = [];
    await page.route('**/api/lead', async (route) => {
      capturedLeadBodies.push(route.request().postDataJSON() as Record<string, unknown>);
      await route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({
          ok: true,
          leadId: 'LU-FORM99',
          finalPreTaxCad: 350,
          areaName: 'Edmonton',
          smsPrefillHref: 'sms:+17807101503',
          telegramDispatched: true,
          capiDispatched: true,
          mode: 'live',
        }),
      });
    });

    await page.goto('/airbnb-cleaning-edmonton');
    const b2bForm = page.locator('[data-b2b-form]');
    await b2bForm.scrollIntoViewIfNeeded();
    await b2bForm.locator('[data-b2b-role="realtor"]').click();
    await b2bForm.locator('[data-b2b-props]').fill('5');
    await b2bForm.locator('[data-b2b-name]').fill('Alex Chen');
    await b2bForm.locator('[data-b2b-phone]').fill('(780) 710-1503');
    await b2bForm.locator('[data-b2b-submit]').click();
    await expect(b2bForm.locator('[data-b2b-error]')).toContainText('CASL SMS consent');
    await b2bForm.locator('[data-b2b-casl]').check();
    await b2bForm.locator('[data-b2b-submit]').click();
    await expect(b2bForm.locator('[data-b2b-success]')).toBeVisible();
    expect(capturedLeadBodies.at(-1)?.leadType).toBe('b2b_partner');

    await page.goto('/gift-a-clean');
    const giftForm = page.locator('[data-gift-form]');
    await giftForm.scrollIntoViewIfNeeded();
    await giftForm.locator('[data-gift-preset="350"]').click();
    await giftForm.locator('[data-gift-recipient]').fill('Sarah & Mark');
    await giftForm.locator('[data-gift-name]').fill('Jordan Taylor');
    await giftForm.locator('[data-gift-phone]').fill('(780) 710-1503');
    await giftForm.locator('[data-gift-submit]').click();
    await expect(giftForm.locator('[data-gift-error]')).toContainText('CASL SMS consent');
    await giftForm.locator('[data-gift-casl]').check();
    await giftForm.locator('[data-gift-submit]').click();
    await expect(giftForm.locator('[data-gift-success]')).toBeVisible();
    expect(capturedLeadBodies.at(-1)?.leadType).toBe('gift_certificate');

    await page.setViewportSize({ width: 390, height: 844 });
    for (const mobileRoute of ['/', '/pricing', '/checklist']) {
      await page.goto(mobileRoute);
      const overflowCheck = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflowCheck.scrollWidth).toBeLessThanOrEqual(overflowCheck.innerWidth);
    }

    await page.goto('/');
    const stickyBar = page.locator('[aria-label="Quick mobile booking actions"]');
    await expect(stickyBar).toBeVisible();
    await expect(stickyBar.locator('[data-sticky-sms]')).toBeVisible();
  });

  test('Promo threshold, FRIEND30 code, ?ref= banner, 3-zone card switcher, photo lightbox, and ReferralStrip on /', async ({
    page,
  }) => {
    await page.goto('/');

    const calc = page.locator('[data-calculator-root]');
    await calc.locator('[data-service-btn="regular"]').click();
    await calc.locator('[data-bed-btn="1"]').click();
    await calc.locator('[data-bath-btn="1"]').click();
    await expect(calc.locator('[data-quote-final]')).toHaveText('$139');
    await expect(calc.locator('[data-row-promo]')).toBeHidden();

    await calc.locator('[data-promo-code-input]').fill('FRIEND30');
    await calc.locator('[data-promo-apply-btn]').click();
    await expect(calc.locator('[data-quote-final]')).toHaveText('$109');
    await expect(calc.locator('[data-row-promo]')).toBeVisible();

    const firstCard = page.locator('[data-service-card]').first();
    const cardImg = firstCard.locator('[data-card-img]');
    const initialSrc = await cardImg.getAttribute('src');
    const secondZoneBtn = firstCard.locator('[data-card-zone-btn]').nth(1);
    const expectedZoneSrc = await secondZoneBtn.getAttribute('data-src');
    await secondZoneBtn.click();
    await expect(secondZoneBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(cardImg).toHaveAttribute('src', expectedZoneSrc!);
    expect(expectedZoneSrc).not.toBe(initialSrc);

    const openModalBtn = page.locator('[data-open-photo-modal]').first();
    await openModalBtn.scrollIntoViewIfNeeded();
    await openModalBtn.click();
    const photoModal = page.locator('#photo-detail-modal');
    await expect(photoModal).toBeVisible();
    await photoModal.locator('button[aria-label="Close surface inspection modal"]').click();
    await expect(photoModal).toBeHidden();

    const refWidget = page.locator('[data-referral-widget]');
    await refWidget.scrollIntoViewIfNeeded();
    await refWidget.locator('[data-ref-name-input]').fill('Jordan');
    await expect(refWidget.locator('[data-ref-generated-url]')).toHaveText(
      'https://levelupcleaning.ca/?ref=JORDAN30',
    );

    await page.goto('/?ref=OLENA30');
    const refBanner = page.locator('[data-referral-banner]');
    await expect(refBanner).toBeVisible();
    await expect(refBanner).toContainText('OLENA30');
  });

  test('Clean hero single figure, unnumbered tabs/pills, collapsed checklist drawers, non-sticky 3-column partner desk, and photo modal on desktop & 390x844 mobile', async ({
    page,
  }) => {
    await page.goto('/');

    const heroSection = page.locator('main > section').first();
    await expect(heroSection.locator('figure')).toHaveCount(1);

    const homeBodyText = await page.locator('body').innerText();
    for (const forbiddenOverlay of [
      'Included FREE in Move-Out ($45 Value)',
      'From $139 CAD • Instant 30s Price',
      'Inspect ↗',
      '50-Pt RTA Inspection',
    ]) {
      expect(homeBodyText).not.toContain(forbiddenOverlay);
    }

    const zoneLabels = await page
      .locator('[data-card-zone-btn]')
      .evaluateAll((els) => els.map((el) => (el.textContent || '').trim()));
    expect(zoneLabels.length).toBeGreaterThanOrEqual(12);
    for (const label of zoneLabels) {
      expect(label).not.toMatch(/^0\d\b/);
    }

    const xrayPillLabels = await page
      .locator('[data-xray-pill]')
      .evaluateAll((els) => els.map((el) => (el.textContent || '').trim()));
    expect(xrayPillLabels.length).toBeGreaterThanOrEqual(13);
    for (const label of xrayPillLabels) {
      expect(label).not.toMatch(/^0\d\b/);
    }

    const partnerDesk = page.locator('#partner-desk');
    await expect(partnerDesk).toBeVisible();
    const stickyCount = await partnerDesk.evaluate((root) => {
      const all = [root, ...Array.from(root.querySelectorAll('*'))];
      return all.filter((el) => el.classList.contains('lg:sticky')).length;
    });
    expect(stickyCount).toBe(0);
    await expect(partnerDesk.locator('article')).toHaveCount(3);
    const partnerGrid = partnerDesk.locator('.md\\:grid-cols-3');
    await expect(partnerGrid).toBeVisible();
    const desktopPartnerCols = await partnerGrid.evaluate(
      (el) => getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length,
    );
    expect(desktopPartnerCols).toBe(3);

    const homeDrawers = page.locator('[data-checklist-expand]');
    expect(await homeDrawers.count()).toBeGreaterThan(0);
    const homeInitialStates = await homeDrawers.evaluateAll((els) =>
      els.map((el) => (el as HTMLDetailsElement).open),
    );
    expect(homeInitialStates.every((isOpen) => isOpen === false)).toBe(true);
    const firstHomeDrawer = page.locator('[data-checklist-expand]:visible').first();
    await expect(firstHomeDrawer).not.toHaveAttribute('open', '');
    await firstHomeDrawer.scrollIntoViewIfNeeded();
    await firstHomeDrawer.locator('summary').click();
    expect(await firstHomeDrawer.evaluate((el) => (el as HTMLDetailsElement).open)).toBe(true);

    const openCard = page.locator('[data-open-photo-modal]').first();
    await openCard.scrollIntoViewIfNeeded();
    await openCard.click();
    const photoModal = page.locator('#photo-detail-modal');
    await expect(photoModal).toBeVisible();
    await photoModal.locator('button[aria-label="Close surface inspection modal"]').click();
    await expect(photoModal).toBeHidden();

    await page.goto('/checklist');
    const checklistDrawers = page.locator('[data-checklist-expand]');
    expect(await checklistDrawers.count()).toBeGreaterThan(0);
    const checklistInitialStates = await checklistDrawers.evaluateAll((els) =>
      els.map((el) => (el as HTMLDetailsElement).open),
    );
    expect(checklistInitialStates.every((isOpen) => isOpen === false)).toBe(true);
    const firstChecklistDrawer = page.locator('[data-checklist-expand]:visible').first();
    await expect(firstChecklistDrawer).not.toHaveAttribute('open', '');
    await firstChecklistDrawer.scrollIntoViewIfNeeded();
    await firstChecklistDrawer.locator('summary').click();
    expect(await firstChecklistDrawer.evaluate((el) => (el as HTMLDetailsElement).open)).toBe(
      true,
    );

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const mobileOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(mobileOverflow.scrollWidth).toBeLessThanOrEqual(mobileOverflow.innerWidth);
    const mobileOpenCard = page.locator('[data-open-photo-modal]').first();
    await mobileOpenCard.scrollIntoViewIfNeeded();
    await mobileOpenCard.click();
    await expect(page.locator('#photo-detail-modal')).toBeVisible();
    await page
      .locator('#photo-detail-modal button[aria-label="Close surface inspection modal"]')
      .click();
    await expect(page.locator('#photo-detail-modal')).toBeHidden();
  });

  test('Hero atmospheric backdrop with single clean figure, Services dropdown panel, and Footer SVG social links', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');

    const heroSection = page.locator('main > section').first();
    const backdropImg = heroSection.locator('[data-hero-backdrop] img');
    await expect(backdropImg.first()).toBeAttached();
    expect(await backdropImg.count()).toBeGreaterThanOrEqual(1);
    const backdropLoaded = await backdropImg
      .first()
      .evaluate((img) => (img as HTMLImageElement).complete);
    expect(backdropLoaded).toBe(true);
    await expect(heroSection.locator('figure')).toHaveCount(1);
    await expect(heroSection.locator('figure').first()).toBeVisible();
    await expect(heroSection.locator('figure .absolute')).toHaveCount(0);

    const servicesDropdown = page
      .locator('header [data-nav-dropdown]')
      .filter({ has: page.locator('summary', { hasText: 'Services' }) })
      .first();
    const servicesSummary = servicesDropdown.locator('summary');
    const servicesPanel = servicesDropdown.locator('[data-nav-panel]');
    await expect(servicesSummary).toBeVisible();
    await expect(servicesPanel).toBeHidden();
    await servicesSummary.click();
    await expect(servicesDropdown).toHaveAttribute('open', '');
    await expect(servicesPanel).toBeVisible();

    const footer = page.locator('footer');
    await footer.scrollIntoViewIfNeeded();
    for (const network of ['instagram', 'facebook']) {
      const socialLink = footer.locator(`a[data-social-link="${network}"]`);
      await expect(socialLink).toHaveCount(1);
      await expect(socialLink).toBeVisible();
      await expect(socialLink.locator('svg')).toHaveCount(1);
      await expect(socialLink).toHaveAttribute('href', /^https:\/\//);
      const ariaLabel = await socialLink.getAttribute('aria-label');
      expect((ariaLabel ?? '').trim().length).toBeGreaterThan(0);
      expect(ariaLabel!.toLowerCase()).toContain(network);
    }
    await expect(footer.locator('span', { hasText: /^Facebook:/ })).toHaveCount(0);
    await expect(footer.locator('span', { hasText: /^Instagram:/ })).toHaveCount(0);
  });

  test('Custom editorial 404 page renders noindex, calculator & SMS links, and is excluded from /sitemap.xml', async ({
    page,
  }) => {
    const response = await page.goto('/non-existent-edmonton-page-404');
    expect(response?.status()).toBe(404);

    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/i);
    await expect(
      page.getByRole('heading', { level: 1, name: /couldn.t find that page/i }),
    ).toBeVisible();
    await expect(page.locator('main a[href="/#quote-calculator"]').first()).toBeVisible();

    const smsLink = page.locator('main a[href^="sms:+17807101503"]').first();
    await expect(smsLink).toBeVisible();
    await expect(smsLink).toContainText('+1 (780) 710-1503');

    await expect(page.locator('.rounded-3xl')).toHaveCount(0);
    await expect(page.locator('.rounded-2xl')).toHaveCount(0);
    await expect(page.locator('.animate-ping')).toHaveCount(0);

    const sitemapRes = await page.request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).not.toContain('/404');
    expect(sitemapXml).not.toContain('404.html');
  });

  test('Quote calculator sends invisible formStartedAtMs and shows calm SMS fallback CTA on HTTP 429', async ({
    page,
  }) => {
    const capturedPayloads: Array<Record<string, unknown>> = [];

    await page.route('**/api/lead', async (route) => {
      if (route.request().method() === 'POST') {
        capturedPayloads.push(route.request().postDataJSON() as Record<string, unknown>);
        await route.fulfill({
          status: 429,
          headers: {
            'Retry-After': '600',
          },
          contentType: 'application/json; charset=utf-8',
          body: JSON.stringify({
            ok: false,
            error: 'Too many quote requests from this connection.',
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto('/');

    const calc = page.locator('#quote-calculator[data-calculator-root]');
    await calc.scrollIntoViewIfNeeded();
    await calc.locator('[data-name-input]').fill('Jordan Taylor');
    await calc.locator('[data-phone-input]').fill('(780) 710-1503');
    await calc.locator('[data-casl-checkbox]').check();
    await calc.locator('[data-submit-btn]').click();

    await expect.poll(() => capturedPayloads.length).toBe(1);
    const sent = capturedPayloads[0];
    expect(typeof sent.formStartedAtMs).toBe('number');
    expect(Number.isFinite(sent.formStartedAtMs as number)).toBe(true);
    expect(sent.formStartedAtMs as number).toBeGreaterThan(0);

    const errorBox = calc.locator('[data-form-error]');
    await expect(calc.locator('[data-form-success]')).toBeHidden();
    await expect(errorBox).toBeVisible();
    await expect(errorBox).toContainText(/too many requests/i);

    const smsCta = errorBox.locator('a[href^="sms:+17807101503"]');
    await expect(smsCta).toBeVisible();
    await expect(smsCta).toContainText('+1 (780) 710-1503');
  });

  test('UI polish verification: How It Works steps, compact seasonal strip, seamless hero dissolve, smooth photo zoom, and static X-Ray images', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'How It Works', exact: true })).toBeVisible();
    const homeRawText = (await page.locator('body').textContent()) ?? '';
    const homeVisibleText = await page.locator('body').innerText();
    for (const stepLabel of ['Step 1', 'Step 2', 'Step 3', 'Step 4']) {
      expect(homeRawText).toContain(stepLabel);
      expect(homeVisibleText).toMatch(new RegExp(`\\b${stepLabel}\\b`, 'i'));
    }
    expect(homeRawText).not.toMatch(/Step\s+01/i);
    expect(homeVisibleText).not.toMatch(/Step\s+01/i);
    expect(homeVisibleText).not.toContain('How Your Calm, $0-Upfront Visit Works');

    const seasonalStrip = page.locator('[data-seasonal-strip]');
    await expect(seasonalStrip).toBeVisible();
    const stripBox = await seasonalStrip.boundingBox();
    expect(stripBox?.height ?? 99).toBeLessThanOrEqual(36);
    const stripText = (await seasonalStrip.innerText()).trim();
    expect(stripText).toContain('Instant Price →');
    expect(stripText.length).toBeLessThanOrEqual(70);

    const heroSection = page.locator('main > section').first();
    const heroBorderBottom = await heroSection.evaluate(
      (el) => getComputedStyle(el).borderBottomWidth,
    );
    expect(heroBorderBottom).toBe('0px');
    const heroBackdrop = heroSection.locator('[data-hero-backdrop]');
    await expect(heroBackdrop).toHaveCount(1);
    await expect(heroBackdrop).toHaveClass(/hero-backdrop-mask/);
    const heroDissolve = heroSection.locator('.hero-dissolve-blur');
    await expect(heroDissolve).toHaveCount(1);
    await expect(heroDissolve).toHaveClass(/backdrop-blur-\[8px\]/);

    const zoomImg = page.locator('.photo-zoom-img').first();
    await expect(zoomImg).toBeVisible();
    const zoomTransition = await zoomImg.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        property: style.transitionProperty,
        duration: style.transitionDuration,
      };
    });
    expect(zoomTransition.property).toContain('scale');
    expect(zoomTransition.duration).toMatch(/1\.15s/);

    const xrayImgs = page.locator('[data-xray-stage] img');
    await expect(xrayImgs).toHaveCount(2);
    const xrayImgClasses = await xrayImgs.evaluateAll((imgs) =>
      imgs.map((img) => img.getAttribute('class') || ''),
    );
    for (const cls of xrayImgClasses) {
      expect(cls).not.toContain('photo-zoom-img');
      expect(cls).not.toContain('scale-[');
    }

    await page.goto('/guides');
    const guideZoomImg = page.locator('article img.photo-zoom-img').first();
    await expect(guideZoomImg).toBeVisible();
    const guideZoomTransition = await guideZoomImg.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        property: style.transitionProperty,
        duration: style.transitionDuration,
      };
    });
    expect(guideZoomTransition.property).toContain('scale');
    expect(guideZoomTransition.duration).toMatch(/1\.15s/);

    await page.goto('/pricing');
    const pricingText = await page.locator('body').innerText();
    expect(pricingText).not.toContain('2026 Transparent Rate Sheet');
  });
});
