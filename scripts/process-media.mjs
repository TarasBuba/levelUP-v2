#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEBSITE_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(WEBSITE_ROOT, '..');

const PUBLIC_DIR = path.join(WEBSITE_ROOT, 'public');
const MEDIA_DIR = path.join(PUBLIC_DIR, 'media');
const PHOTOS_RAW_DIRS = [
  path.join(MEDIA_DIR, 'photos', 'raw'),
  path.join(REPO_ROOT, 'data', 'website_raw'),
];
const PHOTOS_OUT_DIR = path.join(MEDIA_DIR, 'photos');
const VIDEOS_OUT_DIR = path.join(MEDIA_DIR, 'videos');

const MANIFEST_PATH = path.join(WEBSITE_ROOT, 'src', 'data', 'media_manifest.json');

const PHOTO_SPECS = [
  { id: 'hero_kitchen', slug: 'hero-kitchen', aspect: '16:9', targetRatio: 16 / 9, focalY: 0.5 },
  { id: 'xray_bathroom', slug: 'xray-bathroom', aspect: '16:9', targetRatio: 16 / 9, focalY: 0.5 },
  { id: 'moveout_condo', slug: 'moveout-condo', aspect: '4:3', targetRatio: 4 / 3, focalY: 0.5 },
  { id: 'winter_entryway', slug: 'winter-entryway', aspect: '4:3', targetRatio: 4 / 3, focalY: 0.5 },
  { id: 'holiday_living', slug: 'holiday-living', aspect: '4:3', targetRatio: 4 / 3, focalY: 0.5 },
  {
    id: 'clean_oven_interior',
    slug: 'clean-oven-interior',
    aspect: '4:3',
    targetRatio: 4 / 3,
    focalY: 0.5,
    alt: 'Built-in stainless-steel oven with open glass door revealing a degreased black enamel interior cavity and spotless chrome racks framed by white-oak cabinetry',
    usage: 'Hero Action Mosaic, Move-Out Oven Card & Kitchen Checklist Proof',
  },
  {
    id: 'clean_stovetop_hood',
    slug: 'clean-stovetop-hood',
    aspect: '4:3',
    targetRatio: 4 / 3,
    focalY: 0.5,
    alt: 'Hand polishing brushed stainless range-hood baffle filter and induction cooktop streak-free with sage microfiber cloth and amber botanical spray',
    usage: 'Deep Reset Card & Kitchen Surface Craftsmanship Grid',
  },
  {
    id: 'clean_inside_cabinets',
    slug: 'clean-inside-cabinets',
    aspect: '4:3',
    targetRatio: 4 / 3,
    focalY: 0.52,
    alt: 'Empty white-oak Edmonton condo kitchen upper cabinet shelf being wiped clean inside corners with folded sage microfiber cloth for move-out walkthrough',
    usage: 'Move-Out Cabinet Detailing, Kitchen Checklist & RTA Guide',
  },
  {
    id: 'clean_shower_squeegee',
    slug: 'clean-shower-squeegee',
    aspect: '4:3',
    targetRatio: 4 / 3,
    focalY: 0.5,
    alt: 'Frameless walk-in glass shower enclosure with streak-free clear glass panels, matte-black rain showerhead and fixtures, beige porcelain tile, and neatly folded white bath mat',
    usage: 'Hero Action Mosaic, Bathroom Checklist & Deep Cleaning Page',
  },
  {
    id: 'clean_baseboards_trim',
    slug: 'clean-baseboards-trim',
    aspect: '4:3',
    targetRatio: 4 / 3,
    focalY: 0.5,
    alt: 'Detailing crisp white painted wood baseboards and white-oak floor edge using natural wooden bristle brush and folded sage microfiber cloth',
    usage: 'Baseboards Craftsmanship Card & Bedrooms Checklist Proof',
  },
  {
    id: 'clean_airbnb_staging',
    slug: 'clean-airbnb-staging',
    aspect: '4:3',
    targetRatio: 4 / 3,
    focalY: 0.5,
    alt: 'Sunlit downtown Edmonton high-rise condo bedroom staged with crisp white duvet linens, rolled white spa towels on an oak bed, spotless hardwood floors, and winter skyline views',
    usage: 'Airbnb Turnover Card, Sticky Partner Desk & Central Edmonton Hub',
  },
  {
    id: 'clean_quartz_island_wipe',
    slug: 'clean-quartz-island-wipe',
    aspect: '16:9',
    targetRatio: 16 / 9,
    focalY: 0.5,
    alt: 'Clutter-free sunlit Edmonton kitchen featuring a gleaming Calacatta quartz waterfall island, white-oak cabinetry, stainless-steel range and hood, and crisp neighbourhood window views',
    usage: 'Primary Hero Cleaning Action Frame & Deep Cleaning Page',
  },
  {
    id: 'clean_botanical_caddy',
    slug: 'clean-botanical-caddy',
    aspect: '4:3',
    targetRatio: 4 / 3,
    focalY: 0.5,
    alt: 'Organized grey felt cleaning caddy on a solid oak bench stocked with rolled sage and cream waffle microfiber cloths, wooden bristle brush, stainless squeegee, and frosted botanical spray bottles',
    usage: 'Botanical Formulas Craftsmanship Card & Checklist Extras',
  },
  {
    id: 'clean_winter_holiday_prep',
    slug: 'clean-winter-holiday-prep',
    aspect: '4:3',
    targetRatio: 4 / 3,
    focalY: 0.5,
    alt: 'Bright clutter-free Edmonton dining and living room with spotless white-oak hardwood floors, solid oak dining table, brass linear pendant, and black-framed residential street windows',
    usage: 'Seasonal Reset Craftsmanship Card & Gift a Clean Hero',
  },
  {
    id: 'clean_eucalyptus_spray_kit',
    slug: 'clean-eucalyptus-spray-kit',
    aspect: '4:3',
    targetRatio: 4 / 3,
    focalY: 0.5,
    alt: 'Spotless open-concept downtown Edmonton high-rise condo kitchen with a clear white quartz waterfall island, flat-panel cabinetry, stainless-steel appliances, oak floors, and panoramic skyline views',
    usage: 'Partner Portfolio Card & Checklist Extras Proof',
  },
  {
    id: 'clean_hardwood_floors',
    slug: 'clean-hardwood-floors',
    aspect: '4:3',
    targetRatio: 4 / 3,
    focalY: 0.62,
    alt: 'Spotless residue-free white-oak hardwood planks and crisp white trim detailed with pH-neutral floor care in a sunlit Edmonton hallway',
    usage: 'Recurring Eco Clean Card, Floor Checklist & West Edmonton Hub',
  },
  {
    id: 'clean_salt_porcelain_foyer',
    slug: 'clean-salt-porcelain-foyer',
    aspect: '4:3',
    targetRatio: 4 / 3,
    focalY: 0.58,
    alt: 'Salt-free porcelain tile entryway floor and tidy winter mudroom bench in an Edmonton home with snow visible outside the front door',
    usage: 'Winter Road Salt Card & Winter Salt Safety Guide',
  },
  {
    id: 'clean_marble_vanity_bath',
    slug: 'clean-marble-vanity-bath',
    aspect: '4:3',
    targetRatio: 4 / 3,
    focalY: 0.68,
    alt: 'Spotless marble bathroom vanity with rolled white spa towels, polished chrome faucet, and crystal-clear glass shower enclosure',
    usage: 'Hard-Water Bath Craftsmanship Card & Bathroom Checklist Proof',
  },
  {
    id: 'hero_bg_editorial',
    slug: 'hero-edmonton-panorama-v3',
    aspect: '16:9',
    targetRatio: 16 / 9,
    focalY: 0.75,
    alt: 'Panoramic sunlit view of Edmonton Walterdale Bridge, North Saskatchewan River Valley, and downtown skyline with Stantec Tower',
    usage: 'Homepage Hero Full-Bleed Atmospheric Background',
  },
];

const PHOTO_WIDTHS = [640, 1024, 1440];

const VIDEO_SPECS = [
  {
    id: 'pet_supervisors',
    slug: 'pet-supervisors',
    source: path.join(REPO_ROOT, 'data', 'posts', 'rendered', 'custom_reels', 'logo_reel_98b741d641.mp4'),
    posterTimeSec: 12.0,
    maxBytes: 4.4 * 1024 * 1024,
  },
  {
    id: 'polished_faucet',
    slug: 'polished-faucet',
    source: path.join(REPO_ROOT, 'data', 'posts', 'rendered', 'wed_story_2_custom_c25a3570.mp4'),
    posterTimeSec: 8.0,
    maxBytes: 4.4 * 1024 * 1024,
  },
  {
    id: 'friday_reset',
    slug: 'friday-reset',
    source: path.join(REPO_ROOT, 'data', 'posts', 'rendered', 'friday_reset_reel_studio.mp4'),
    posterTimeSec: 4.5,
    maxBytes: 4.4 * 1024 * 1024,
  },
];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

async function processLogo() {
  const srcPath = path.join(REPO_ROOT, 'data', 'branding', 'final_chosen_logo.jpg');
  if (!fs.existsSync(srcPath)) {
    throw new Error(`Master logo not found: ${srcPath}`);
  }
  ensureDir(MEDIA_DIR);

  const { data, info } = await sharp(srcPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;

  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      if (r < 200 && g < 210 && b < 200) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const pad = 0;
  const left = Math.max(0, minX - pad);
  const top = Math.max(0, minY - pad);
  const cropW = Math.min(width - left, maxX - minX + 1 + pad * 2);
  const cropH = Math.min(height - top, maxY - minY + 1 + pad * 2);

  const ssaaSize = 1024;
  const croppedSquare = await sharp(srcPath)
    .extract({ left, top, width: cropW, height: cropH })
    .resize(ssaaSize, ssaaSize, { fit: 'fill', kernel: 'lanczos3' })
    .ensureAlpha()
    .raw()
    .toBuffer();

  const half = ssaaSize / 2;
  const radius = half - 5.5;
  const feather = 2.0;
  for (let y = 0; y < ssaaSize; y++) {
    for (let x = 0; x < ssaaSize; x++) {
      const dx = x + 0.5 - half;
      const dy = y + 0.5 - half;
      const dist = Math.hypot(dx, dy);
      const idx = (y * ssaaSize + x) * 4;
      if (dist >= radius + feather) {
        croppedSquare[idx + 3] = 0;
      } else if (dist > radius - feather) {
        const t = (radius + feather - dist) / (2 * feather);
        const smooth = t * t * (3 - 2 * t);
        croppedSquare[idx + 3] = Math.round(smooth * 255);
      } else {
        croppedSquare[idx + 3] = 255;
      }
    }
  }

  const ssaaSharp = sharp(croppedSquare, {
    raw: { width: ssaaSize, height: ssaaSize, channels: 4 },
  });

  const webpPath = path.join(MEDIA_DIR, 'logo-badge.webp');
  const pngPath = path.join(MEDIA_DIR, 'logo-badge.png');
  const faviconPath = path.join(PUBLIC_DIR, 'favicon.png');

  await ssaaSharp
    .clone()
    .resize(256, 256, { kernel: 'lanczos3' })
    .webp({ quality: 86, alphaQuality: 100, effort: 6 })
    .toFile(webpPath);

  await ssaaSharp
    .clone()
    .resize(256, 256, { kernel: 'lanczos3' })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toFile(pngPath);

  await ssaaSharp
    .clone()
    .resize(64, 64, { kernel: 'lanczos3' })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toFile(faviconPath);

  console.log('[logo] Generated:', {
    cropBox: { left, top, cropW, cropH },
    webpBytes: fs.statSync(webpPath).size,
    pngBytes: fs.statSync(pngPath).size,
    faviconBytes: fs.statSync(faviconPath).size,
  });
}

function findRawPhoto(id) {
  const exts = ['.png', '.jpg', '.jpeg', '.webp'];
  for (const dir of PHOTOS_RAW_DIRS) {
    if (!fs.existsSync(dir)) continue;
    for (const ext of exts) {
      const p = path.join(dir, `${id}${ext}`);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

async function writeUnderBudget(pipelineFactory, outPath, format, startQuality, minQuality, maxBytes) {
  let q = startQuality;
  while (q >= minQuality) {
    let p = pipelineFactory();
    if (format === 'avif') {
      p = p.avif({ quality: q, effort: 6, chromaSubsampling: '4:2:0' });
    } else if (format === 'webp') {
      p = p.webp({ quality: q, effort: 6, smartSubsample: true });
    } else {
      p = p.jpeg({ quality: q, mozjpeg: true, progressive: true });
    }
    const buf = await p.toBuffer();
    if (buf.length <= maxBytes || q <= minQuality) {
      fs.writeFileSync(outPath, buf);
      return { bytes: buf.length, quality: q };
    }
    q -= 4;
  }
  throw new Error(`Failed encoding ${outPath}`);
}

async function processPhotos(filterId = null) {
  ensureDir(PHOTOS_OUT_DIR);
  const report = [];
  const specs = filterId ? PHOTO_SPECS.filter((s) => s.id === filterId) : PHOTO_SPECS;

  for (const spec of specs) {
    const rawPath = findRawPhoto(spec.id);
    if (!rawPath) {
      console.warn(`[photos] Skipping ${spec.id} — raw file not found in ${PHOTOS_RAW_DIRS.join(', ')}`);
      continue;
    }

    const meta = await sharp(rawPath).metadata();
    const srcW = meta.width;
    const srcH = meta.height;

    let cropW = srcW;
    let cropH = srcH;
    const srcRatio = srcW / srcH;
    if (Math.abs(srcRatio - spec.targetRatio) > 0.02) {
      if (srcRatio > spec.targetRatio) {
        cropW = Math.round(srcH * spec.targetRatio);
      } else {
        cropH = Math.round(srcW / spec.targetRatio);
      }
    }
    const cropLeft = Math.floor((srcW - cropW) / 2);
    const cropTop = Math.max(0, Math.min(srcH - cropH, Math.round((srcH - cropH) * (spec.focalY ?? 0.5))));

    const entry = {
      id: spec.id,
      slug: spec.slug,
      aspect: spec.aspect,
      srcset: {
        avif: PHOTO_WIDTHS.map((w) => `/media/photos/${spec.slug}-${w}w.avif ${w}w`).join(', '),
        webp: PHOTO_WIDTHS.map((w) => `/media/photos/${spec.slug}-${w}w.webp ${w}w`).join(', '),
      },
      variants: {},
    };

    for (const w of PHOTO_WIDTHS) {
      const h = Math.round(w / spec.targetRatio);
      const maxBytes = w <= 640 ? 55 * 1024 : w <= 1024 ? 83 * 1024 : 138 * 1024;
      const makePipe = () =>
        sharp(rawPath)
          .extract({ left: cropLeft, top: cropTop, width: cropW, height: cropH })
          .resize(w, h, { kernel: 'lanczos3' });

      const avifName = `${spec.slug}-${w}w.avif`;
      const webpName = `${spec.slug}-${w}w.webp`;

      const avifRes = await writeUnderBudget(
        makePipe,
        path.join(PHOTOS_OUT_DIR, avifName),
        'avif',
        w === 1440 ? 56 : 58,
        32,
        maxBytes
      );
      const webpRes = await writeUnderBudget(
        makePipe,
        path.join(PHOTOS_OUT_DIR, webpName),
        'webp',
        w === 1440 ? 76 : 78,
        38,
        maxBytes
      );

      entry.variants[String(w)] = {
        width: w,
        height: h,
        avif: { path: `/media/photos/${avifName}`, width: w, height: h, bytes: avifRes.bytes },
        webp: { path: `/media/photos/${webpName}`, width: w, height: h, bytes: webpRes.bytes },
      };
    }

    const fbW = 1200;
    const fbH = Math.round(fbW / spec.targetRatio);
    const fbName = `${spec.slug}-fallback.jpg`;
    const fbRes = await writeUnderBudget(
      () =>
        sharp(rawPath)
          .extract({ left: cropLeft, top: cropTop, width: cropW, height: cropH })
          .resize(fbW, fbH, { kernel: 'lanczos3' }),
      path.join(PHOTOS_OUT_DIR, fbName),
      'jpeg',
      80,
      42,
      145 * 1024
    );
    entry.fallback = {
      path: `/media/photos/${fbName}`,
      width: fbW,
      height: fbH,
      bytes: fbRes.bytes,
    };

    report.push(entry);
    console.log(`[photos] Processed ${spec.id}:`, {
      '640w': `${Math.round(entry.variants['640'].avif.bytes / 1024)}KB avif / ${Math.round(entry.variants['640'].webp.bytes / 1024)}KB webp`,
      '1024w': `${Math.round(entry.variants['1024'].avif.bytes / 1024)}KB avif / ${Math.round(entry.variants['1024'].webp.bytes / 1024)}KB webp`,
      '1440w': `${Math.round(entry.variants['1440'].avif.bytes / 1024)}KB avif / ${Math.round(entry.variants['1440'].webp.bytes / 1024)}KB webp`,
      fallback: `${Math.round(fbRes.bytes / 1024)}KB jpg`,
    });
  }

  if (fs.existsSync(MANIFEST_PATH)) {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    manifest.photos = manifest.photos || {};
    for (const item of report) {
      const prev = manifest.photos[item.id] || {};
      const spec = PHOTO_SPECS.find((s) => s.id === item.id);
      manifest.photos[item.id] = {
        id: item.id,
        slug: item.slug,
        aspect: item.aspect,
        alt: spec?.alt || prev.alt || '',
        usage: spec?.usage || prev.usage || '',
        srcset: item.srcset,
        variants: item.variants,
        fallback: item.fallback,
      };
    }
    fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  }

  return report;
}

async function processVideos() {
  ensureDir(VIDEOS_OUT_DIR);
  const report = [];

  for (const spec of VIDEO_SPECS) {
    if (!fs.existsSync(spec.source)) {
      throw new Error(`Source video missing: ${spec.source}`);
    }

    const mp4Path = path.join(VIDEOS_OUT_DIR, `${spec.slug}.mp4`);
    const tmpPosterPng = path.join(VIDEOS_OUT_DIR, `.${spec.slug}-poster-tmp.png`);
    const posterAvifPath = path.join(VIDEOS_OUT_DIR, `${spec.slug}-poster.avif`);
    const posterWebpPath = path.join(VIDEOS_OUT_DIR, `${spec.slug}-poster.webp`);

    const probeJson = JSON.parse(
      execFileSync(
        'ffprobe',
        ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', spec.source],
        { encoding: 'utf8' }
      )
    );
    const hasAudio = probeJson.streams.some((s) => s.codec_type === 'audio');
    const durationSec = Number.parseFloat(probeJson.format.duration || '0');

    let crf = 26;
    while (crf <= 32) {
      const args = [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        spec.source,
        '-vf',
        'scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,format=yuv420p',
        '-c:v',
        'libx264',
        '-preset',
        'slow',
        '-profile:v',
        'main',
        '-level',
        '3.1',
        '-crf',
        String(crf),
        '-movflags',
        '+faststart',
      ];
      if (hasAudio) {
        args.push('-c:a', 'aac', '-b:a', '96k', '-ac', '2');
      } else {
        args.push('-an');
      }
      args.push(mp4Path);

      execFileSync('ffmpeg', args, { stdio: 'inherit' });
      const size = fs.statSync(mp4Path).size;
      if (size <= spec.maxBytes || crf >= 32) {
        break;
      }
      crf += 2;
    }

    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-ss',
        String(spec.posterTimeSec),
        '-i',
        spec.source,
        '-frames:v',
        '1',
        '-q:v',
        '2',
        tmpPosterPng,
      ],
      { stdio: 'inherit' }
    );

    const makePosterPipe = () =>
      sharp(tmpPosterPng).resize(540, 960, { fit: 'cover', position: 'centre', kernel: 'lanczos3' });

    const avifRes = await writeUnderBudget(makePosterPipe, posterAvifPath, 'avif', 54, 30, 29 * 1024);
    const webpRes = await writeUnderBudget(makePosterPipe, posterWebpPath, 'webp', 74, 44, 29 * 1024);

    if (fs.existsSync(tmpPosterPng)) fs.unlinkSync(tmpPosterPng);

    const mp4Bytes = fs.statSync(mp4Path).size;
    report.push({
      id: spec.id,
      slug: spec.slug,
      durationSec: Number(durationSec.toFixed(2)),
      width: 720,
      height: 1280,
      mp4: { path: `/media/videos/${spec.slug}.mp4`, bytes: mp4Bytes, crf },
      poster: {
        width: 540,
        height: 960,
        avif: { path: `/media/videos/${spec.slug}-poster.avif`, bytes: avifRes.bytes },
        webp: { path: `/media/videos/${spec.slug}-poster.webp`, bytes: webpRes.bytes },
      },
    });

    console.log(`[videos] Processed ${spec.id}:`, {
      mp4MB: (mp4Bytes / (1024 * 1024)).toFixed(2),
      crf,
      posterAvifKB: (avifRes.bytes / 1024).toFixed(1),
      posterWebpKB: (webpRes.bytes / 1024).toFixed(1),
    });
  }

  return report;
}

async function main() {
  const only = process.argv[2] || 'all';
  const filterId = process.argv[3] || null;
  if (only === 'all' || only === 'logo') await processLogo();
  if (only === 'all' || only === 'photos') await processPhotos(filterId);
  if (only === 'all' || only === 'videos') await processVideos();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
