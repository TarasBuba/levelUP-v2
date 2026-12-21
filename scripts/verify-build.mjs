import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { scanCommentsInProject } from './strip-comments.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const websiteRoot = resolve(__dirname, '..');
const distDir = resolve(websiteRoot, 'dist');

const EXPECTED_INDEXABLE_ROUTES = [
  '/',
  '/move-out-cleaning-edmonton',
  '/deep-cleaning-edmonton',
  '/recurring-cleaning-edmonton',
  '/airbnb-cleaning-edmonton',
  '/pricing',
  '/checklist',
  '/areas/central-edmonton-condos',
  '/areas/southwest-edmonton-homes',
  '/areas/west-mature-edmonton',
  '/areas/st-albert-sherwood-park',
  '/guides',
  '/guides/edmonton-winter-salt-floor-safety',
  '/guides/why-oven-self-clean-destroys-control-boards',
  '/guides/edmonton-hard-water-matte-black-fixtures',
  '/guides/alberta-move-out-inspection-checklist',
  '/gift-a-clean',
  '/privacy',
];

const EXPECTED_LP_ROUTES = ['/lp/move-out', '/lp/deep-reset', '/lp/pet-safe'];
const EXPECTED_NOINDEX_ROUTES = [...EXPECTED_LP_ROUTES];
const ALL_EXPECTED_ROUTES = [...EXPECTED_INDEXABLE_ROUTES, ...EXPECTED_NOINDEX_ROUTES];

const FORBIDDEN_CLAIM_RULES = [
  { label: '$2,000,000', regex: /\$2,000,000(?!\d)/i },
  { label: '$2M', regex: /\$2\s*M\b/i },
  { label: 'insured', regex: /\binsured\b/i },
  { label: 'insurance', regex: /\binsurance\b/i },
  { label: 'bonded', regex: /\bbonded\b/i },
  { label: 'WCB', regex: /\bWCB\b/i },
  { label: "Workers' Compensation", regex: /workers['’]?\s+compensation/i },
  { label: 'free re-clean', regex: /free\s+re-?clean/i },
  { label: 're-clean guarantee', regex: /re-?clean\s+guarantee/i },
  { label: 'touch-up guarantee', regex: /touch-?up\s+guarantee/i },
  { label: '555-LVL1', regex: /555-LVL1/i },
];

const SECRET_LEAK_RULES = [
  { label: 'TELEGRAM_BOT_TOKEN', regex: /TELEGRAM_BOT_TOKEN/ },
  { label: 'META_CAPI_TOKEN', regex: /META_CAPI_TOKEN/ },
  { label: 'UPSTASH_REDIS_REST_TOKEN', regex: /UPSTASH_REDIS_REST_TOKEN/ },
  { label: 'BLOB_READ_WRITE_TOKEN', regex: /BLOB_READ_WRITE_TOKEN/ },
  { label: 'RESEND_API_KEY', regex: /RESEND_API_KEY/ },
  { label: 'saveToVercelBlob', regex: /\bsaveToVercelBlob\b/ },
  { label: 'admin-action', regex: /admin-action/i },
  { label: 'AUTHORIZED_TELEGRAM_ADMIN_IDS', regex: /AUTHORIZED_TELEGRAM_ADMIN_IDS/ },
  { label: '633982504', regex: /633982504/ },
  { label: '332623386', regex: /332623386/ },
  { label: 'whsec secret', regex: /\bwhsec[_A-Za-z0-9-]*/ },
  { label: 'Telegram bot token literal', regex: /bot\d+:[A-Za-z0-9_-]{30,}/ },
];

const SOURCE_BANNED_DIRS = ['src', 'functions', 'api'];
const SOURCE_BANNED_EXTENSIONS = new Set([
  '.ts',
  '.mts',
  '.mjs',
  '.js',
  '.astro',
  '.json',
  '.css',
  '.html',
  '.txt',
  '.sql',
]);
const SOURCE_BANNED_RULES = [
  { label: 'BLOB_READ_WRITE_TOKEN', regex: /BLOB_READ_WRITE_TOKEN/ },
  { label: 'saveToVercelBlob', regex: /\bsaveToVercelBlob\b/ },
  { label: 'admin-action', regex: /admin-action/i },
  { label: 'AUTHORIZED_TELEGRAM_ADMIN_IDS', regex: /AUTHORIZED_TELEGRAM_ADMIN_IDS/ },
  { label: '633982504', regex: /633982504/ },
  { label: '332623386', regex: /332623386/ },
];

const TEXT_SCAN_EXTENSIONS = new Set(['.html', '.js', '.css', '.txt', '.xml', '.mjs', '.json']);
const MAX_GZIP_JS_BYTES = 20 * 1024;
const MAX_PHOTO_BYTES = 180 * 1024;

function walkFiles(dir) {
  const results = [];
  if (!existsSync(dir)) return results;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

function routeToHtmlPath(route) {
  if (route === '/') {
    return join(distDir, 'index.html');
  }
  const clean = route.replace(/^\/+/, '').replace(/\/+$/, '');
  return join(distDir, clean, 'index.html');
}

function routeToCanonicalUrl(route) {
  if (route === '/') {
    return 'https://levelupcleaning.ca/';
  }
  return `https://levelupcleaning.ca${route}`;
}

function hasNoindexMeta(html) {
  return (
    /<meta\b[^>]*name=(['"])robots\1[^>]*content=(['"])[^'"]*noindex[^'"]*\2/i.test(html) ||
    /<meta\b[^>]*content=(['"])[^'"]*noindex[^'"]*\1[^>]*name=(['"])robots\2/i.test(html)
  );
}

function resolveInternalDistTarget(rawRef) {
  const trimmed = rawRef.trim();
  if (
    !trimmed ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('tel:') ||
    trimmed.startsWith('sms:') ||
    trimmed.startsWith('javascript:') ||
    trimmed.startsWith('data:')
  ) {
    return null;
  }

  const withoutQueryHash = trimmed.split(/[?#]/)[0];
  if (!withoutQueryHash || withoutQueryHash.startsWith('/api/')) {
    return null;
  }

  if (!withoutQueryHash.startsWith('/')) {
    return null;
  }

  if (withoutQueryHash === '/') {
    return [join(distDir, 'index.html')];
  }

  const relPath = withoutQueryHash.replace(/^\/+/, '').replace(/\/+$/, '');
  return [
    join(distDir, relPath),
    join(distDir, relPath, 'index.html'),
    join(distDir, `${relPath}.html`),
  ];
}

const errors = [];

const commentViolations = scanCommentsInProject(websiteRoot);
if (commentViolations.length > 0) {
  for (const v of commentViolations) {
    errors.push(`Comment(s) found in source/config file "${v.file}" (${v.count} occurrence(s))`);
  }
}

let scannedSourceFiles = 0;
for (const subDir of SOURCE_BANNED_DIRS) {
  const fullSubDir = join(websiteRoot, subDir);
  for (const filePath of walkFiles(fullSubDir)) {
    const relPath = relative(websiteRoot, filePath).replace(/\\/g, '/');
    if (/admin-action/i.test(relPath)) {
      errors.push(`Banned legacy admin-action file found in workspace: ${relPath}`);
    }
    const ext = extname(filePath).toLowerCase();
    if (!SOURCE_BANNED_EXTENSIONS.has(ext)) continue;
    scannedSourceFiles += 1;
    const sourceContent = readFileSync(filePath, 'utf8');
    for (const rule of SOURCE_BANNED_RULES) {
      if (rule.regex.test(sourceContent)) {
        errors.push(`Banned legacy/secret pattern "${rule.label}" matched in ${relPath}`);
      }
    }
  }
}

if (!existsSync(distDir)) {
  console.error(`[verify-build] FAIL: dist directory does not exist at ${distDir}`);
  process.exit(1);
}

for (const route of ALL_EXPECTED_ROUTES) {
  const htmlPath = routeToHtmlPath(route);
  if (!existsSync(htmlPath)) {
    errors.push(`Missing built HTML page for route "${route}" (${relative(distDir, htmlPath)})`);
  }
}

const allDistFiles = walkFiles(distDir);
const htmlFiles = allDistFiles.filter((f) => extname(f).toLowerCase() === '.html');
const expectedHtmlCount = ALL_EXPECTED_ROUTES.length + 1;
if (htmlFiles.length !== expectedHtmlCount) {
  errors.push(`Expected exactly ${expectedHtmlCount} HTML pages in dist/, found ${htmlFiles.length}`);
}

const notFoundHtmlPath = join(distDir, '404.html');
if (!existsSync(notFoundHtmlPath)) {
  errors.push('Missing required custom error page dist/404.html');
} else {
  const notFoundHtml = readFileSync(notFoundHtmlPath, 'utf8');
  if (!hasNoindexMeta(notFoundHtml)) {
    errors.push('dist/404.html is missing <meta name="robots" content="noindex...">');
  }
}

for (const metaFile of ['sitemap.xml', 'robots.txt', 'llms.txt', '_headers']) {
  const full = join(distDir, metaFile);
  if (!existsSync(full)) {
    errors.push(`Missing required root file dist/${metaFile}`);
  }
}

const headersPath = join(distDir, '_headers');
if (existsSync(headersPath)) {
  const headersContent = readFileSync(headersPath, 'utf8');
  for (const requiredHeader of [
    'X-Content-Type-Options: nosniff',
    'X-Frame-Options: DENY',
    'Cross-Origin-Opener-Policy: same-origin',
    'Cross-Origin-Resource-Policy: same-origin',
    'X-Permitted-Cross-Domain-Policies: none',
    'Content-Security-Policy:',
    "object-src 'none'",
    "form-action 'self';",
  ]) {
    if (!headersContent.includes(requiredHeader)) {
      errors.push(`dist/_headers is missing required header directive "${requiredHeader}"`);
    }
  }
}

for (const filePath of allDistFiles) {
  const ext = extname(filePath).toLowerCase();
  if (!TEXT_SCAN_EXTENSIONS.has(ext)) continue;

  const content = readFileSync(filePath, 'utf8');
  const rel = relative(distDir, filePath).replace(/\\/g, '/');

  for (const rule of FORBIDDEN_CLAIM_RULES) {
    if (rule.regex.test(content)) {
      errors.push(`Forbidden claim "${rule.label}" matched in dist/${rel}`);
    }
  }

  for (const secretRule of SECRET_LEAK_RULES) {
    if (secretRule.regex.test(content)) {
      errors.push(`Potential secret leak (${secretRule.label}) matched in dist/${rel}`);
    }
  }
}

let verifiedInternalRefs = 0;

const VISIBLE_TEXT_RULES = [
  { label: 'Edmonton/Alberta postal FSA code', regex: /\bT[4-9][A-Z]\b/ },
  { label: 'FSA wording', regex: /\bFSAs?\b/ },
  { label: 'How LevelUp Compares Across', regex: /How LevelUp Compares Across/i },
  { label: 'Edmonton Median', regex: /Edmonton Median/i },
  { label: '30-company median', regex: /30-company median/i },
  { label: 'What Typical Cleaners Miss', regex: /What Typical Cleaners Miss/i },
];

function stripExecutableScripts(source) {
  return source.replace(/<script\b(?![^>]*type=(['"])application\/ld\+json\1)[^>]*>[\s\S]*?<\/script>/gi, '');
}

const llmsPath = join(distDir, 'llms.txt');
if (existsSync(llmsPath)) {
  const llmsContent = readFileSync(llmsPath, 'utf8');
  for (const textRule of VISIBLE_TEXT_RULES) {
    if (textRule.regex.test(llmsContent)) {
      errors.push(`Competitor / postal violation "${textRule.label}" matched in dist/llms.txt`);
    }
  }
}

for (const htmlPath of htmlFiles) {
  const rel = relative(distDir, htmlPath).replace(/\\/g, '/');
  const html = readFileSync(htmlPath, 'utf8');

  const antiSlopPatterns = [
    { label: 'rounded-3xl', regex: /\brounded-3xl\b/ },
    { label: 'rounded-2xl', regex: /\brounded-2xl\b/ },
    { label: 'animate-ping', regex: /\banimate-ping\b/ },
    { label: 'surface-quiet-luxury', regex: /\bsurface-quiet-luxury\b/ },
    { label: 'data-hero-postal', regex: /\bdata-hero-postal\b/ },
    { label: 'data-postal-input', regex: /\bdata-postal-input\b/ },
    { label: 'data-b2b-postal', regex: /\bdata-b2b-postal\b/ },
  ];
  for (const slopRule of antiSlopPatterns) {
    if (slopRule.regex.test(html)) {
      errors.push(`Anti-slop / postal violation "${slopRule.label}" matched in dist/${rel}`);
    }
  }

  const visibleHtml = stripExecutableScripts(html);
  for (const textRule of VISIBLE_TEXT_RULES) {
    if (textRule.regex.test(visibleHtml)) {
      errors.push(`Competitor / postal violation "${textRule.label}" matched in dist/${rel}`);
    }
  }

  const ldMatches = [
    ...html.matchAll(/<script\b[^>]*type=(['"])application\/ld\+json\1[^>]*>([\s\S]*?)<\/script>/gi),
  ];

  const graphTypes = new Set();

  if (ldMatches.length === 0) {
    errors.push(`Missing <script type="application/ld+json"> on dist/${rel}`);
  } else {
    for (const match of ldMatches) {
      try {
        const parsed = JSON.parse(match[2]);
        if (
          parsed['@context'] !== 'https://schema.org' ||
          !Array.isArray(parsed['@graph']) ||
          parsed['@graph'].length === 0
        ) {
          errors.push(`Invalid JSON-LD @graph structure in dist/${rel}`);
        } else {
          for (const node of parsed['@graph']) {
            if (node && typeof node['@type'] === 'string') {
              graphTypes.add(node['@type']);
            }
          }
        }
      } catch (err) {
        errors.push(
          `Unparsable JSON-LD in dist/${rel}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  if (rel === 'pricing/index.html' && !graphTypes.has('OfferCatalog')) {
    errors.push('dist/pricing/index.html JSON-LD @graph must contain OfferCatalog');
  }
  if (rel === 'checklist/index.html' && !graphTypes.has('ItemList')) {
    errors.push('dist/checklist/index.html JSON-LD @graph must contain ItemList');
  }

  const attrMatches = [...html.matchAll(/\b(?:src|href|poster)=(['"])(.*?)\1/gi)];
  for (const [, , rawVal] of attrMatches) {
    const candidates = resolveInternalDistTarget(rawVal);
    if (!candidates) continue;
    verifiedInternalRefs += 1;
    if (!candidates.some((c) => existsSync(c))) {
      errors.push(`Broken internal reference "${rawVal}" in dist/${rel}`);
    }
  }

  const srcsetMatches = [...html.matchAll(/\bsrcset=(['"])(.*?)\1/gi)];
  for (const [, , srcsetVal] of srcsetMatches) {
    const entries = srcsetVal
      .split(',')
      .map((part) => part.trim().split(/\s+/)[0])
      .filter(Boolean);
    for (const urlPart of entries) {
      const candidates = resolveInternalDistTarget(urlPart);
      if (!candidates) continue;
      verifiedInternalRefs += 1;
      if (!candidates.some((c) => existsSync(c))) {
        errors.push(`Broken internal srcset asset "${urlPart}" in dist/${rel}`);
      }
    }
  }
}

const sitemapPath = join(distDir, 'sitemap.xml');
const sitemapContent = existsSync(sitemapPath) ? readFileSync(sitemapPath, 'utf8') : '';
const sitemapLocs = [...sitemapContent.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);

if (sitemapLocs.length !== EXPECTED_INDEXABLE_ROUTES.length) {
  errors.push(
    `Expected exactly ${EXPECTED_INDEXABLE_ROUTES.length} URLs in dist/sitemap.xml, found ${sitemapLocs.length}`,
  );
}

for (const indexableRoute of EXPECTED_INDEXABLE_ROUTES) {
  const expectedLoc = routeToCanonicalUrl(indexableRoute);
  if (!sitemapLocs.includes(expectedLoc)) {
    errors.push(`Missing indexable canonical URL "${expectedLoc}" in dist/sitemap.xml`);
  }
}

if (
  sitemapContent.includes('/lp/') ||
  sitemapContent.includes('/admin/') ||
  sitemapContent.includes('/404')
) {
  errors.push('dist/sitemap.xml must contain ZERO /lp/*, /admin/*, or /404 routes');
}

for (const noindexRoute of EXPECTED_NOINDEX_ROUTES) {
  if (sitemapContent.includes(noindexRoute)) {
    errors.push(`Noindex route "${noindexRoute}" must NOT appear in dist/sitemap.xml`);
  }

  const pagePath = routeToHtmlPath(noindexRoute);
  if (!existsSync(pagePath)) continue;

  const pageHtml = readFileSync(pagePath, 'utf8');
  if (!hasNoindexMeta(pageHtml)) {
    errors.push(`${noindexRoute} is missing <meta name="robots" content="noindex...">`);
  }
}

for (const lpRoute of EXPECTED_LP_ROUTES) {
  const lpHtmlPath = routeToHtmlPath(lpRoute);
  if (!existsSync(lpHtmlPath)) continue;

  const lpHtml = readFileSync(lpHtmlPath, 'utf8');
  if (/<nav\b/i.test(lpHtml)) {
    errors.push(`${lpRoute} contains a <nav> element (must be distraction-free AdFunnelLayout)`);
  }

  const headerMatch = lpHtml.match(/<header\b[\s\S]*?<\/header>/i);
  if (headerMatch) {
    const headerHrefs = [...headerMatch[0].matchAll(/<a\b[^>]*href=(['"])(.*?)\1/gi)].map(
      (m) => m[2],
    );
    for (const href of headerHrefs) {
      if (!href.startsWith('#')) {
        errors.push(`${lpRoute} header contains nav exit link href="${href}"`);
      }
    }
  }
}

const astroAssetsDir = join(distDir, '_astro');
const jsFiles = existsSync(astroAssetsDir)
  ? walkFiles(astroAssetsDir).filter((f) => extname(f).toLowerCase() === '.js')
  : [];

let totalRawJsBytes = 0;
let totalGzipJsBytes = 0;

for (const jsFile of jsFiles) {
  const buf = readFileSync(jsFile);
  totalRawJsBytes += buf.byteLength;
  totalGzipJsBytes += gzipSync(buf, { level: 9 }).byteLength;
}

if (totalGzipJsBytes > MAX_GZIP_JS_BYTES) {
  errors.push(
    `Total gzipped client JS (${totalGzipJsBytes} bytes) exceeds 20 KB (${MAX_GZIP_JS_BYTES} bytes) budget`,
  );
}

const photosDir = join(distDir, 'media', 'photos');
const rawPhotosDirs = [
  join(distDir, 'media', 'photos', 'raw'),
  join(distDir, 'photos', 'raw'),
];

for (const rawDir of rawPhotosDirs) {
  if (existsSync(rawDir)) {
    errors.push(
      `Raw unoptimized directory must not exist in build output: ${relative(distDir, rawDir)}`,
    );
  }
}

const photoFiles = walkFiles(photosDir);
let maxPhotoSeenBytes = 0;
if (photoFiles.length === 0) {
  errors.push('No optimized photos found in dist/media/photos/');
}

for (const photoPath of photoFiles) {
  const size = statSync(photoPath).size;
  if (size > maxPhotoSeenBytes) maxPhotoSeenBytes = size;
  if (size > MAX_PHOTO_BYTES) {
    errors.push(
      `Photo dist/${relative(distDir, photoPath).replace(/\\/g, '/')} is ${size} bytes (> 180 KB limit)`,
    );
  }
}

if (errors.length > 0) {
  console.error(`\n[verify-build] FAILED with ${errors.length} error(s):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  [
    `[verify-build] PASSED deterministic dist/ verification:`,
    `  - Zero-comment source audit: 0 files with comments`,
    `  - Source legacy/secret audit (${scannedSourceFiles} files in src/functions/api): 0 banned matches`,
    `  - HTML routes: ${htmlFiles.length}/${expectedHtmlCount} (18 indexable + 3 /lp/* noindex + 404.html; sitemap.xml=${sitemapLocs.length})`,
    `  - Root deployment files: sitemap.xml, robots.txt, llms.txt, _headers verified`,
    `  - Forbidden claims & secret leaks: 0 across ${allDistFiles.length} built files`,
    `  - JSON-LD @graph (incl. OfferCatalog on /pricing & ItemList on /checklist) & /lp/* isolation: verified`,
    `  - Client JS bundle (${jsFiles.length} chunks): ${(totalGzipJsBytes / 1024).toFixed(2)} KB gzipped (${totalGzipJsBytes}/${MAX_GZIP_JS_BYTES} bytes; raw ${(totalRawJsBytes / 1024).toFixed(2)} KB)`,
    `  - Static photos (${photoFiles.length} files): max ${(maxPhotoSeenBytes / 1024).toFixed(1)} KB (<= 180 KB), raw/ absent`,
    `  - Internal asset & route links verified: ${verifiedInternalRefs} (0 broken)`,
  ].join('\n'),
);
