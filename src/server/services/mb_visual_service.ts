import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { config } from '../config';
import type { AppDb } from '../db/app_db';
import {
  MB_BRAND_DEFAULTS,
  MB_CROP_PRESETS,
  MB_EPIC_LABELS,
  MB_EPIC_LABELS_HI,
  MB_MOOD_THEMES,
  MB_PILLAR_LABELS,
  MB_PILLAR_LABELS_HI,
  MB_ROLE_LABELS_HI,
  formatSourceBadgeHi,
  normalizeCharacterId,
  type MBCropPreset,
  type MBEpic,
  type MBMoodThemeId,
  type MBPillar,
  type MBSceneBeat,
  type MBShotType,
  type MBSourceType,
  type MBVisualAssetRecord,
} from '../../shared/mbRahasyaTypes';

export interface BuiltinAssetSpec {
  assetKey: string;
  filePrefix: string;
  title: string;
  epic: MBEpic;
  characters: string[];
  moodTags: MBMoodThemeId[];
  shotType: MBShotType;
}

export const BUILTIN_ASSET_SPECS: BuiltinAssetSpec[] = [
  {
    assetKey: 'fin_builtin_wallstreet_hall',
    filePrefix: 'fin_wallstreet_hall_',
    title: 'Wall Street — Neoclassical Exchange Hall',
    epic: 'empires',
    characters: ['wall_street', 'central_bank'],
    moodTags: ['wallstreet_obsidian', 'bullion_amber'],
    shotType: 'establishing_wide',
  },
  {
    assetKey: 'fin_builtin_market_crash',
    filePrefix: 'fin_market_crash_',
    title: 'Crisis Floor — Volatility & Falling Ticker',
    epic: 'crises',
    characters: ['market_crash', 'wall_street'],
    moodTags: ['crisis_crimson', 'wallstreet_obsidian'],
    shotType: 'dramatic_closeup',
  },
  {
    assetKey: 'fin_builtin_gold_vault',
    filePrefix: 'fin_gold_vault_',
    title: 'Sovereign Vault — Stacked Gold Bullion',
    epic: 'empires',
    characters: ['central_bank', 'archive_history'],
    moodTags: ['bullion_amber', 'reserve_emerald'],
    shotType: 'artifact_detail',
  },
  {
    assetKey: 'fin_builtin_mumbai_skyline',
    filePrefix: 'fin_mumbai_skyline_',
    title: 'Dalal Street — Mumbai Financial Skyline',
    epic: 'india',
    characters: ['indian_market', 'corporate_war'],
    moodTags: ['dalal_indigo', 'reserve_emerald'],
    shotType: 'establishing_wide',
  },
  {
    assetKey: 'fin_builtin_exec_boardroom',
    filePrefix: 'fin_exec_boardroom_',
    title: 'Executive Boardroom — Corporate Power',
    epic: 'empires',
    characters: ['corporate_war', 'wall_street'],
    moodTags: ['wallstreet_obsidian', 'bullion_amber'],
    shotType: 'duo_confrontation',
  },
  {
    assetKey: 'fin_builtin_currency_archive',
    filePrefix: 'fin_currency_archive_',
    title: 'Archival Ledger — Currency & History Desk',
    epic: 'crises',
    characters: ['archive_history', 'central_bank'],
    moodTags: ['archive_slate', 'bullion_amber'],
    shotType: 'artifact_detail',
  },
  {
    assetKey: 'fin_builtin_global_logistics',
    filePrefix: 'fin_global_logistics_',
    title: 'Global Supply Chain — Twilight Container Port',
    epic: 'empires',
    characters: ['corporate_war', 'wall_street'],
    moodTags: ['wallstreet_obsidian', 'bullion_amber', 'archive_slate'],
    shotType: 'establishing_wide',
  },
  {
    assetKey: 'fin_builtin_modern_tower',
    filePrefix: 'fin_modern_tower_',
    title: 'Corporate Atrium — European Financial District',
    epic: 'empires',
    characters: ['corporate_war', 'wall_street', 'central_bank'],
    moodTags: ['wallstreet_obsidian', 'reserve_emerald', 'archive_slate'],
    shotType: 'establishing_wide',
  },
];

function getImagesDir(): string {
  return path.resolve(process.cwd(), 'src/assets/images');
}

function findBuiltinFileByPrefix(prefix: string): string | null {
  const dir = getImagesDir();
  if (!fs.existsSync(dir)) return null;
  const match = fs.readdirSync(dir).find((name) => name.startsWith(prefix) && /\.(jpe?g|png|webp)$/i.test(name));
  return match ? path.join(dir, match) : null;
}

export async function seedMbBuiltinVisualAssets(db: AppDb): Promise<{ registered: number; updated: number }> {
  let registered = 0;
  let updated = 0;
  for (const spec of BUILTIN_ASSET_SPECS) {
    const absPath = findBuiltinFileByPrefix(spec.filePrefix);
    if (!absPath) continue;
    const relPath = path.relative(process.cwd(), absPath).replace(/\\/g, '/');

    let width = 1080;
    let height = 1920;
    try {
      const meta = await sharp(absPath).metadata();
      width = meta.width || 1080;
      height = meta.height || 1920;
    } catch {
      // ignore metadata read fallback
    }

    const existing = await db.get<{ id: number }>(
      `SELECT id FROM mb_visual_assets WHERE asset_key = ? LIMIT 1`,
      spec.assetKey
    );
    if (existing) {
      await db.run(
        `UPDATE mb_visual_assets
         SET title = ?, epic = ?, characters_json = ?::jsonb, mood_tags_json = ?::jsonb,
             shot_type = ?, file_path = ?, width = ?, height = ?
         WHERE id = ? AND source = 'builtin'`,
        spec.title,
        spec.epic,
        JSON.stringify(spec.characters),
        JSON.stringify(spec.moodTags),
        spec.shotType,
        relPath,
        width,
        height,
        existing.id
      );
      updated += 1;
      continue;
    }

    await db.run(
      `INSERT INTO mb_visual_assets (
         asset_key, title, epic, characters_json, mood_tags_json, shot_type,
         file_path, mime_type, source, width, height
       ) VALUES (?, ?, ?, ?::jsonb, ?::jsonb, ?, ?, 'image/jpeg', 'builtin', ?, ?)
       ON CONFLICT (asset_key) DO NOTHING`,
      spec.assetKey,
      spec.title,
      spec.epic,
      JSON.stringify(spec.characters),
      JSON.stringify(spec.moodTags),
      spec.shotType,
      relPath,
      width,
      height
    );
    registered += 1;
  }
  return { registered, updated };
}

function parseJsonStringArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map((x) => String(x));
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed.map((x) => String(x)) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function rowToAssetRecord(row: Record<string, unknown>): MBVisualAssetRecord {
  const id = Number(row.id);
  return {
    id,
    assetKey: String(row.asset_key || ''),
    title: String(row.title || ''),
    epic: (['empires', 'crises', 'india'].includes(String(row.epic))
      ? String(row.epic)
      : 'empires') as MBEpic,
    characters: parseJsonStringArray(row.characters_json),
    moodTags: parseJsonStringArray(row.mood_tags_json),
    shotType: (row.shot_type || 'hero_portrait') as MBShotType,
    source: row.source === 'uploaded' ? 'uploaded' : 'builtin',
    mimeType: String(row.mime_type || 'image/jpeg'),
    width: Number(row.width || 1080),
    height: Number(row.height || 1920),
    imageUrl: `/api/v1/mb/assets/${id}/image`,
    createdAt: String(row.created_at || ''),
  };
}

export async function listMbVisualAssets(db: AppDb, characterFilter?: string): Promise<MBVisualAssetRecord[]> {
  const rows = await db.all<Record<string, unknown>>(
    `SELECT * FROM mb_visual_assets ORDER BY source DESC, id ASC`
  );
  const all = rows.map(rowToAssetRecord);
  if (!characterFilter || characterFilter === 'all') return all;
  const norm = normalizeCharacterId(characterFilter) || characterFilter.trim().toLowerCase();
  return all.filter((a) => a.characters.map((c) => c.toLowerCase()).includes(norm));
}

export async function resolveMbAssetDiskPath(
  db: AppDb,
  assetIdOrKey: number | string
): Promise<{ filePath: string; mimeType: string; record: MBVisualAssetRecord } | null> {
  const row =
    typeof assetIdOrKey === 'number'
      ? await db.get<Record<string, unknown>>(`SELECT * FROM mb_visual_assets WHERE id = ? LIMIT 1`, assetIdOrKey)
      : await db.get<Record<string, unknown>>(`SELECT * FROM mb_visual_assets WHERE asset_key = ? LIMIT 1`, assetIdOrKey);

  if (!row) return null;
  const stored = String(row.file_path || '');
  if (!stored) return null;

  const isUploaded = row.source === 'uploaded';
  const baseDir = isUploaded ? path.resolve(config.mbAssetsDir) : path.resolve(process.cwd(), 'src/assets/images');
  const candidate = path.isAbsolute(stored) ? path.resolve(stored) : path.resolve(process.cwd(), stored);

  if (!candidate.startsWith(baseDir + path.sep) && candidate !== baseDir) {
    return null;
  }
  if (!fs.existsSync(candidate)) return null;

  return {
    filePath: candidate,
    mimeType: String(row.mime_type || 'image/jpeg'),
    record: rowToAssetRecord(row),
  };
}

export async function saveUploadedMbVisualAsset(
  db: AppDb,
  params: {
    title: string;
    epic: MBEpic;
    characters: string[];
    moodTags: MBMoodThemeId[];
    shotType: MBShotType;
    dataUrl: string;
  }
): Promise<MBVisualAssetRecord> {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(params.dataUrl.trim());
  if (!match) {
    throw new Error('Only JPEG, PNG, or WebP images are supported.');
  }
  const rawMime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const ext = rawMime === 'image/png' ? 'png' : rawMime === 'image/webp' ? 'webp' : 'jpg';
  const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');

  if (buf.length < 1024) {
    throw new Error('Image file is too small or corrupted.');
  }
  if (buf.length > 8 * 1024 * 1024) {
    throw new Error('Image size must be 8 MB or smaller.');
  }

  fs.mkdirSync(config.mbAssetsDir, { recursive: true });
  const assetKey = `mb_upload_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const outAbs = path.join(config.mbAssetsDir, `${assetKey}.${ext}`);

  // Re-encode safely via sharp to strip metadata & ensure valid raster image
  const img = sharp(buf).rotate();
  const meta = await img.metadata();
  const width = Math.min(2160, meta.width || 1080);
  const height = Math.min(3840, meta.height || 1920);
  if (ext === 'png') {
    await img.resize({ width: 1620, withoutEnlargement: true }).png({ quality: 90 }).toFile(outAbs);
  } else if (ext === 'webp') {
    await img.resize({ width: 1620, withoutEnlargement: true }).webp({ quality: 90 }).toFile(outAbs);
  } else {
    await img.resize({ width: 1620, withoutEnlargement: true }).jpeg({ quality: 90, mozjpeg: true }).toFile(outAbs);
  }

  const normalizedChars = Array.from(
    new Set(
      params.characters
        .map((c) => normalizeCharacterId(c) || c.trim().toLowerCase())
        .filter(Boolean)
    )
  );
  const relPath = path.relative(process.cwd(), outAbs).replace(/\\/g, '/');

  const inserted = await db.get<{ id: number }>(
    `INSERT INTO mb_visual_assets (
       asset_key, title, epic, characters_json, mood_tags_json, shot_type,
       file_path, mime_type, source, width, height
     ) VALUES (?, ?, ?, ?::jsonb, ?::jsonb, ?, ?, ?, 'uploaded', ?, ?)
     RETURNING id`,
    assetKey,
    params.title.trim(),
    params.epic,
    JSON.stringify(normalizedChars),
    JSON.stringify(params.moodTags.length > 0 ? params.moodTags : ['wallstreet_obsidian']),
    params.shotType,
    relPath,
    rawMime,
    width,
    height
  );

  const row = await db.get<Record<string, unknown>>(
    `SELECT * FROM mb_visual_assets WHERE id = ? LIMIT 1`,
    inserted!.id
  );
  return rowToAssetRecord(row!);
}

export async function deleteUploadedMbVisualAsset(db: AppDb, id: number): Promise<boolean> {
  const row = await db.get<{ source: string; file_path: string }>(
    `SELECT source, file_path FROM mb_visual_assets WHERE id = ? LIMIT 1`,
    id
  );
  if (!row) return false;
  if (row.source !== 'uploaded') {
    throw new Error('Built-in paintings cannot be deleted.');
  }
  const baseDir = path.resolve(config.mbAssetsDir);
  const candidate = path.isAbsolute(row.file_path)
    ? path.resolve(row.file_path)
    : path.resolve(process.cwd(), row.file_path);
  if (candidate.startsWith(baseDir + path.sep) && fs.existsSync(candidate)) {
    fs.unlinkSync(candidate);
  }
  await db.run(`DELETE FROM mb_visual_assets WHERE id = ?`, id);
  return true;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const ORPHAN_HINDI_TAIL_WORDS = new Set([
  'लिए', 'का', 'की', 'के', 'को', 'में', 'से', 'पर', 'ने', 'था', 'थी', 'थे', 'है', 'हैं', 'हूँ', 'हो', 'भी', 'ही', 'तो', 'या', 'और',
]);

function wrapCaptionLines(text: string, maxCharsPerLine = 19): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 2) return [words.join(' ')].filter(Boolean);

  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if ((current + ' ' + w).length <= maxCharsPerLine) {
      current += ' ' + w;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);

  // Rebalance so short postpositions/auxiliaries ("लिए", "है", "के") are NEVER orphaned alone on the final line
  if (lines.length >= 2) {
    const lastLine = lines[lines.length - 1];
    const lastWords = lastLine.split(/\s+/).filter(Boolean);
    const prevWords = lines[lines.length - 2].split(/\s+/).filter(Boolean);
    const lastClean = lastWords[0]?.replace(/[^\p{L}\p{M}\p{N}]/gu, '') || '';
    if (
      lastWords.length === 1 &&
      prevWords.length >= 2 &&
      (lastClean.length <= 4 || ORPHAN_HINDI_TAIL_WORDS.has(lastClean))
    ) {
      const moved = prevWords.pop()!;
      lines[lines.length - 2] = prevWords.join(' ');
      lines[lines.length - 1] = `${moved} ${lastLine}`;
    }
  }

  return lines.slice(0, 4);
}

/**
 * Builds SVG <tspan> runs with explicit &#160; word separators so librsvg NEVER collapses
 * spaces between words (fixing "KrishnaneArjunko" / "AajPEHLEtumutro").
 */
function buildSpacedCaptionTspans(
  line: string,
  highlightSet: Set<string>,
  highlightColor: string,
  baseColor = '#FFFBF2'
): string {
  const words = line.trim().split(/\s+/).filter(Boolean);
  return words
    .map((word, idx) => {
      const clean = word.replace(/[^\p{L}\p{M}\p{N}]/gu, '').toLowerCase();
      const isHighlight = Boolean(clean && highlightSet.has(clean));
      const fill = isHighlight ? highlightColor : baseColor;
      const weight = isHighlight ? '800' : '700';
      const sep = idx < words.length - 1 ? `<tspan fill="${baseColor}">&#160;</tspan>` : '';
      return `<tspan fill="${fill}" font-weight="${weight}">${escapeXml(word)}</tspan>${sep}`;
    })
    .join('');
}

/**
 * Estimates true rendered horizontal pixel width for mixed Devanagari / Latin text in librsvg.
 * Strips zero-width combining matras/vowel marks (U+0900..0903, U+093A..094F, U+0951..0957, U+0962..0963)
 * and accounts for halant conjunct compression so badges & caption pills hug text symmetrically.
 */
function estimateVisualTextWidth(text: string, fontSize: number, isHindi = true): number {
  if (!text) return 0;
  let units = 0;
  let prevWasHalant = false;
  for (const ch of text) {
    const cp = ch.codePointAt(0) || 0;
    // Zero-width Devanagari combining vowel signs, nukta, chandrabindu, anusvara
    if (
      (cp >= 0x0900 && cp <= 0x0903) ||
      (cp >= 0x093a && cp <= 0x093c) ||
      (cp >= 0x0941 && cp <= 0x094c) ||
      (cp >= 0x0951 && cp <= 0x0957) ||
      (cp >= 0x0962 && cp <= 0x0963)
    ) {
      units += cp === 0x093e ? 0.28 : 0.04; // aa-matra (ा) has modest advance width
      prevWasHalant = false;
      continue;
    }
    if (cp === 0x094d) {
      // Virama/halant forms half-conjunct
      prevWasHalant = true;
      continue;
    }
    if (cp === 0x093f || cp === 0x0940) {
      // short-i / long-ii matra
      units += 0.26;
      prevWasHalant = false;
      continue;
    }
    if (ch === ' ' || ch === '\u00A0') {
      units += 0.28;
    } else if (cp >= 0x0900 && cp <= 0x097f) {
      units += prevWasHalant ? 0.56 : 0.72;
    } else if (ch === '•' || ch === '|' || ch === '/' || ch === ':') {
      units += 0.34;
    } else if (ch === 'i' || ch === 'l' || ch === 'I' || ch === '1' || ch === '.' || ch === ',') {
      units += 0.30;
    } else if (ch === 'W' || ch === 'M' || ch === 'w' || ch === 'm') {
      units += 0.90;
    } else if (cp >= 0x41 && cp <= 0x5a) {
      units += isHindi ? 0.64 : 0.75;
    } else {
      units += 0.56;
    }
    prevWasHalant = false;
  }
  return Math.round(units * fontSize);
}

function estimateWordmarkBoxWidth(wordmark: string, fontSize: number, isHindi = true): number {
  const textW = estimateVisualTextWidth(wordmark, fontSize, isHindi);
  const trackingW = isHindi ? 0 : Math.round(Math.max(0, wordmark.length - 1) * 0.85);
  return Math.max(Math.round(fontSize * 4.2), textW + trackingW + Math.round(fontSize * 2.15));
}

/**
 * Renders the crisp, filmic color-graded HERO painting plane (Layer 1 for 2.5D Ken Burns).
 */
export async function renderMbArtBackdropPng(params: {
  assetPath: string;
  cropPreset?: MBCropPreset;
  moodTheme?: MBMoodThemeId;
  width?: number;
  height?: number;
  oversample?: number; // e.g., 1.20 for ultra-smooth eased 2.5D zoompan
}): Promise<Buffer> {
  const width = params.width || 1080;
  const height = params.height || 1920;
  const targetW = Math.round(width * (params.oversample || 1));
  const targetH = Math.round(height * (params.oversample || 1));

  const theme = MB_MOOD_THEMES[params.moodTheme || 'wallstreet_obsidian'] || MB_MOOD_THEMES.wallstreet_obsidian;
  const cropSpec = MB_CROP_PRESETS[(params.cropPreset || 'full') as MBCropPreset] || MB_CROP_PRESETS.full;

  // Allow distinct cinematic close-ups and detail framing while staying crisp
  const scale = Math.max(1.0, Math.min(1.38, cropSpec.zoom));
  const scaledW = Math.round(targetW * scale);
  const scaledH = Math.round(targetH * scale);

  const maxLeft = Math.max(0, scaledW - targetW);
  const maxTop = Math.max(0, scaledH - targetH);
  const extractLeft = Math.max(0, Math.min(maxLeft, Math.round(maxLeft * cropSpec.gravityX)));
  const extractTop = Math.max(0, Math.min(maxTop, Math.round(maxTop * cropSpec.gravityY)));

  const artBuf = await sharp(params.assetPath)
    .resize(scaledW, scaledH, {
      fit: 'cover',
      position: 'center',
      kernel: 'lanczos3',
    })
    .extract({ left: extractLeft, top: extractTop, width: targetW, height: targetH })
    .linear(1.09, -9)
    .modulate({ saturation: 1.14, brightness: 0.98 })
    .sharpen({ sigma: 0.95, m1: 0.7, m2: 1.8 })
    .toBuffer();

  const gradeSvg = Buffer.from(`
    <svg width="${targetW}" height="${targetH}" viewBox="0 0 ${targetW} ${targetH}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="cineVig" cx="50%" cy="40%" r="74%">
          <stop offset="50%" stop-color="rgba(0,0,0,0)" />
          <stop offset="84%" stop-color="rgba(${theme.tintRgb.r},${theme.tintRgb.g},${theme.tintRgb.b},0.22)" />
          <stop offset="100%" stop-color="${theme.vignetteColor}" stop-opacity="0.72" />
        </radialGradient>
        <linearGradient id="moodGlow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="rgba(${theme.tintRgb.r},${theme.tintRgb.g},${theme.tintRgb.b},0.14)" />
          <stop offset="46%" stop-color="rgba(0,0,0,0)" />
          <stop offset="100%" stop-color="rgba(${Math.round(theme.tintRgb.r * 0.35)},${Math.round(theme.tintRgb.g * 0.25)},${Math.round(theme.tintRgb.b * 0.25)},0.28)" />
        </linearGradient>
      </defs>
      <rect width="${targetW}" height="${targetH}" fill="url(#moodGlow)" />
      <rect width="${targetW}" height="${targetH}" fill="url(#cineVig)" />
    </svg>
  `);

  return sharp(artBuf)
    .composite([{ input: gradeSvg, top: 0, left: 0 }])
    .png({ compressionLevel: 5 })
    .toBuffer();
}

/**
 * Generates the soft atmospheric DEPTH background plane (Layer 0 for 2.5D Ken Burns parallax).
 * Blurred + subtly darkened so the sharp foreground painting glides cleanly in depth above it.
 */
export async function renderMbParallaxBgPng(params: {
  assetPath: string;
  moodTheme?: MBMoodThemeId;
  width?: number;
  height?: number;
  oversample?: number;
}): Promise<Buffer> {
  const targetW = Math.round((params.width || 1080) * (params.oversample || 1.15));
  const targetH = Math.round((params.height || 1920) * (params.oversample || 1.15));
  return sharp(params.assetPath)
    .resize(targetW, targetH, { fit: 'cover', position: 'center', kernel: 'lanczos3' })
    .blur(18)
    .modulate({ saturation: 1.05, brightness: 0.62 })
    .png({ compressionLevel: 4 })
    .toBuffer();
}

/**
 * Generates a soft feathered elliptical focus mask (RGBA) so the sharp hero painting plane
 * blends organically with the slower-moving deep background plane for genuine 2.5D depth-of-field parallax.
 */
export async function renderMbDepthMaskPng(width = 1080, height = 1920): Promise<Buffer> {
  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="depthAlpha" cx="50%" cy="43%" rx="56%" ry="52%">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="1" />
          <stop offset="62%" stop-color="#FFFFFF" stop-opacity="1" />
          <stop offset="86%" stop-color="#FFFFFF" stop-opacity="0.72" />
          <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0.08" />
        </radialGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#depthAlpha)" />
    </svg>
  `);
  return sharp(svg).extractChannel('alpha').png().toBuffer();
}

/**
 * Generates a subtle warm volumetric god-ray corner glow overlay for animated breathing depth.
 */
export async function renderMbLightLeakPng(width = 1080, height = 1920, color = '#FBBF24'): Promise<Buffer> {
  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="leakTop" cx="14%" cy="8%" r="58%">
          <stop offset="0%" stop-color="${color}" stop-opacity="0.34" />
          <stop offset="45%" stop-color="${color}" stop-opacity="0.10" />
          <stop offset="100%" stop-color="${color}" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="leakRight" cx="92%" cy="44%" r="44%">
          <stop offset="0%" stop-color="${color}" stop-opacity="0.18" />
          <stop offset="100%" stop-color="${color}" stop-opacity="0" />
        </radialGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#leakTop)" />
      <rect width="${width}" height="${height}" fill="url(#leakRight)" />
    </svg>
  `);
  return sharp(svg).png().toBuffer();
}

/**
 * Renders ONLY the continuous dark top/bottom cinema scrims so videos can hold them steady
 * across crossfade transitions (preventing brightness flash when scene badges/text fade out).
 */
export async function renderMbScrimOverlayPng(width = 1080, height = 1920): Promise<Buffer> {
  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="topScrim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#050403" stop-opacity="0.62" />
          <stop offset="14%" stop-color="#050403" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="botScrim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="56%" stop-color="#050403" stop-opacity="0" />
          <stop offset="72%" stop-color="#060403" stop-opacity="0.42" />
          <stop offset="88%" stop-color="#050403" stop-opacity="0.68" />
          <stop offset="100%" stop-color="#030202" stop-opacity="0.80" />
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#topScrim)" />
      <rect width="${width}" height="${height}" fill="url(#botScrim)" />
    </svg>
  `);
  return sharp(svg).png().toBuffer();
}

/**
 * Renders the LOCKED cinema chrome overlay (optional scrims + tight serif wordmark + chapter label + handle + progress bar).
 * Free of captions so kinetic phrase beats can cross-fade independently without flashing the brand header.
 */
export async function renderMbChromeOverlayPng(params: {
  sceneIndex: number;
  role: MBSceneBeat['role'];
  epic: MBEpic;
  pillar: MBPillar;
  themeId: MBMoodThemeId;
  sceneCount: number;
  language?: 'hi' | 'hinglish';
  sourceType?: MBSourceType;
  sourceRef?: string;
  yearTag?: string;
  sceneLabel?: string;
  factCallout?: string;
  width?: number;
  height?: number;
  brandWordmark?: string;
  brandHandle?: string;
  includeScrims?: boolean;
  includeProgressBar?: boolean;
}): Promise<Buffer> {
  const width = params.width || 1920;
  const height = params.height || 1080;
  const isLandscape = width > height;
  const includeScrims = params.includeScrims !== false;
  const includeProgressBar = params.includeProgressBar !== false;
  const theme = MB_MOOD_THEMES[params.themeId] || MB_MOOD_THEMES.wallstreet_obsidian;
  const isHindi = params.language !== 'hinglish';

  const requestedWm = (params.brandWordmark || '').trim();
  const isLegacyWm = !requestedWm || /^(arth\s*rahasya|arth\s*studio|mb\s*rahasya)$/i.test(requestedWm);
  const rawWordmark = (isLegacyWm ? MB_BRAND_DEFAULTS.wordmark : requestedWm).toUpperCase().trim();
  const isWordmarkDevanagari = /[\u0900-\u097F]/.test(rawWordmark);
  const wordmark = escapeXml(rawWordmark);
  const handle = escapeXml(
    !params.brandHandle || /arth\s*rahasya/i.test(params.brandHandle)
      ? MB_BRAND_DEFAULTS.handle
      : params.brandHandle
  );
  const epicLabelRaw = isHindi ? MB_EPIC_LABELS_HI[params.epic] : MB_EPIC_LABELS[params.epic].toUpperCase();
  const pillarLabelRaw = isHindi ? MB_PILLAR_LABELS_HI[params.pillar] : MB_PILLAR_LABELS[params.pillar].toUpperCase();
  const sourceBadgeRaw = isHindi ? formatSourceBadgeHi(params.sourceType, params.sourceRef) : (params.sourceRef || '');
  const sourceCompactRaw = sourceBadgeRaw.replace(/^स्रोत:\s*/u, '').trim();
  const sourceLineRaw = sourceCompactRaw
    ? `${epicLabelRaw}  •  ${sourceCompactRaw}`
    : `${epicLabelRaw}  •  ${pillarLabelRaw}`;
  const sourceLineText = escapeXml(sourceLineRaw);

  const isHook = params.sceneIndex === 0 || params.role === 'hook';
  const chapterNum = `${params.sceneIndex + 1}/${Math.max(1, params.sceneCount)}`;
  const roleShort = isHindi
    ? isHook
      ? MB_ROLE_LABELS_HI.hook
      : params.role === 'reveal'
        ? MB_ROLE_LABELS_HI.reveal
        : params.role === 'twist'
          ? MB_ROLE_LABELS_HI.twist
          : params.role === 'mystery'
            ? MB_ROLE_LABELS_HI.mystery
            : params.role === 'cta'
              ? MB_ROLE_LABELS_HI.cta
              : MB_ROLE_LABELS_HI.setup
    : isHook
      ? 'OPENING HOOK'
      : params.role === 'reveal'
        ? 'KEY REVEAL'
        : params.role === 'twist'
          ? 'TURNING POINT'
          : params.role === 'mystery'
            ? 'THE SYSTEM'
            : params.role === 'cta'
              ? 'TAKEAWAY'
              : 'BACKGROUND';
  const beatLabel = `${chapterNum} • ${roleShort}`;

  // Scale cleanly for both 16:9 YouTube landscape (1920x1080) and 9:16 vertical Shorts (1080x1920)
  const padX = Math.round(width * (isLandscape ? 0.042 : 0.052));
  const topY = Math.round(height * (isLandscape ? 0.044 : 0.042));
  const badgeH = Math.round(height * (isLandscape ? 0.052 : 0.030));
  const wordmarkFontSize = Math.round(
    isLandscape
      ? height * (rawWordmark.length > 20 ? 0.0205 : 0.025)
      : width * (rawWordmark.length > 20 ? 0.0185 : 0.025)
  );
  const badgeFontSize = Math.round(isLandscape ? height * 0.021 : width * 0.020);
  const wordmarkBoxW = estimateWordmarkBoxWidth(rawWordmark, wordmarkFontSize, isWordmarkDevanagari);
  const chapterTextW = estimateVisualTextWidth(beatLabel, badgeFontSize, isHindi);
  const chapterBoxW = Math.round(Math.max(badgeFontSize * 5.6, chapterTextW + badgeFontSize * 1.9));
  const accentTickW = Math.max(3, Math.round(wordmarkFontSize * 0.14));
  const accentTickX = padX + Math.round(wordmarkFontSize * 0.56);
  const wmTextX = accentTickX + accentTickW + Math.round(wordmarkFontSize * 0.44);

  const subFontSize = Math.round(isLandscape ? height * 0.0175 : width * 0.0185);
  const subPadX = Math.round(subFontSize * 0.72);
  const subBoxH = Math.round(subFontSize * 1.75);
  const subBoxY = topY + badgeH + Math.round(height * (isLandscape ? 0.014 : 0.014));
  const subEstW = estimateVisualTextWidth(sourceLineRaw, subFontSize, isHindi);
  const subBoxW = Math.min(width - padX * 2, subEstW + subPadX * 2 + 8);

  // Documentary editorial overlays (16:9 landscape only: sleek year badge + optional verified fact card)
  const yearClean = (params.yearTag || '').trim();
  let editorialOverlaySvg = '';
  if (isLandscape && yearClean && (isHook || params.role === 'setup' || params.role === 'twist' || params.role === 'reveal')) {
    const yrFont = Math.round(height * 0.022);
    const yrBoxW = Math.round(Math.max(yrFont * 3.4, estimateVisualTextWidth(yearClean, yrFont, false) + yrFont * 1.5));
    const yrBoxH = Math.round(yrFont * 1.85);
    const yrX = width - padX - yrBoxW;
    const yrY = subBoxY;
    editorialOverlaySvg += `
      <rect x="${yrX}" y="${yrY}" rx="6" ry="6" width="${yrBoxW}" height="${yrBoxH}"
            fill="rgba(10,14,24,0.72)" stroke="${theme.highlightColor}" stroke-opacity="0.45" stroke-width="1.2" />
      <text x="${yrX + Math.round(yrBoxW / 2)}" y="${yrY + Math.round(yrBoxH * 0.67)}" text-anchor="middle"
            font-family="Noto Sans Display, Noto Sans, monospace" font-size="${yrFont}"
            font-weight="700" fill="${theme.highlightColor}" letter-spacing="1.2">${escapeXml(yearClean)}</text>
    `;
  }

  const factRaw = (params.factCallout || '').replace(/\s+/g, ' ').trim();
  if (isLandscape && factRaw && !isHook && params.role !== 'cta') {
    const factLabel = isHindi ? 'तथ्य' : 'FACT';
    const factFont = Math.round(height * 0.019);
    const factLines = wrapCaptionLines(factRaw, 46).slice(0, 2);
    const factLineH = Math.round(factFont * 1.38);
    const cardMaxTextW = Math.max(...factLines.map((l) => estimateVisualTextWidth(l, factFont, isHindi)));
    const cardW = Math.min(Math.round(width * 0.36), Math.max(Math.round(width * 0.22), cardMaxTextW + factFont * 2.6));
    const cardH = Math.round(factFont * 1.55 + factLines.length * factLineH + factFont * 0.7);
    const cardX = padX;
    const cardY = Math.round(height * 0.21);
    editorialOverlaySvg += `
      <rect x="${cardX}" y="${cardY}" rx="8" ry="8" width="${cardW}" height="${cardH}"
            fill="rgba(9,13,22,0.74)" stroke="${theme.accentColor}" stroke-opacity="0.38" stroke-width="1.1" />
      <rect x="${cardX}" y="${cardY}" width="4" height="${cardH}" rx="2" fill="${theme.highlightColor}" />
      <text x="${cardX + 18}" y="${cardY + Math.round(factFont * 1.25)}"
            font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif" font-size="${Math.round(factFont * 0.78)}"
            font-weight="800" fill="${theme.highlightColor}" letter-spacing="1.4">${factLabel}</text>
      ${factLines
        .map(
          (ln, li) => `
        <text x="${cardX + 18}" y="${cardY + Math.round(factFont * 1.45) + (li + 1) * factLineH - Math.round(factLineH * 0.16)}"
              font-family="Noto Sans Devanagari, Noto Sans, sans-serif" font-size="${factFont}"
              font-weight="600" fill="#F8FAFC" fill-opacity="0.95">${escapeXml(ln)}</text>`
        )
        .join('')}
    `;
  }

  const footerY = isLandscape ? Math.round(height * 0.945) : Math.round(height * 0.838);
  const footerFontSize = Math.round(isLandscape ? height * 0.0175 : width * 0.021);
  const barY = Math.round(height * 0.978);
  const barW = Math.round(width - padX * 2);
  const progress = Math.min(1, (params.sceneIndex + 1) / Math.max(1, params.sceneCount));

  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="topScrim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#050608" stop-opacity="0.62" />
          <stop offset="18%" stop-color="#050608" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="botScrim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="60%" stop-color="#050608" stop-opacity="0" />
          <stop offset="80%" stop-color="#050608" stop-opacity="0.45" />
          <stop offset="100%" stop-color="#040507" stop-opacity="0.80" />
        </linearGradient>
        <linearGradient id="goldLine" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="${theme.accentColor}" stop-opacity="0" />
          <stop offset="50%" stop-color="${theme.highlightColor}" stop-opacity="0.72" />
          <stop offset="100%" stop-color="${theme.accentColor}" stop-opacity="0" />
        </linearGradient>
        <filter id="softGlow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#000000" flood-opacity="0.85" />
        </filter>
      </defs>

      ${includeScrims ? `
      <rect width="${width}" height="${height}" fill="url(#topScrim)" />
      <rect width="${width}" height="${height}" fill="url(#botScrim)" />
      ` : ''}

      <!-- Tight Brand Wordmark Badge -->
      <rect x="${padX}" y="${topY}" rx="7" ry="7"
            width="${wordmarkBoxW}" height="${badgeH}"
            fill="rgba(8,10,16,0.72)" stroke="${theme.accentColor}" stroke-opacity="0.58" stroke-width="1.2" />
      <rect x="${accentTickX}" y="${topY + Math.round(badgeH * 0.25)}" width="${accentTickW}" height="${Math.round(badgeH * 0.50)}" rx="2" fill="${theme.highlightColor}" />
      <text x="${wmTextX}" y="${topY + Math.round(badgeH * 0.67)}"
            font-family="${isWordmarkDevanagari ? 'Noto Sans Devanagari, Noto Serif Devanagari, Noto Sans, sans-serif' : 'Noto Sans Display, Noto Sans, sans-serif'}"
            font-size="${wordmarkFontSize}"
            font-weight="700" fill="#FFF8EA" letter-spacing="${isWordmarkDevanagari ? '0' : '0.8'}">${wordmark}</text>

      <!-- Tight Right Chapter Role Badge -->
      <rect x="${width - padX - chapterBoxW}" y="${topY}" rx="7" ry="7"
            width="${chapterBoxW}" height="${badgeH}"
            fill="rgba(8,10,16,0.70)" stroke="${theme.highlightColor}" stroke-opacity="0.42" stroke-width="1.1" />
      <text x="${width - padX - Math.round(chapterBoxW / 2)}" y="${topY + Math.round(badgeH * 0.66)}" text-anchor="middle"
            font-family="Noto Sans Devanagari, Noto Sans Display, Noto Sans, sans-serif" font-size="${badgeFontSize}"
            font-weight="700" fill="${theme.highlightColor}" letter-spacing="${isHindi ? '0' : '1.0'}">${escapeXml(beatLabel)}</text>

      <!-- Readable Dark Backing Strip behind Source Attribution -->
      <rect x="${padX}" y="${subBoxY}" rx="5" ry="5" width="${subBoxW}" height="${subBoxH}"
            fill="rgba(7,9,15,0.68)" stroke="rgba(255,255,255,0.12)" stroke-width="0.9" />
      <text x="${padX + subPadX}" y="${subBoxY + Math.round(subBoxH * 0.68)}"
            font-family="Noto Sans Devanagari, Noto Sans Display, Noto Sans, sans-serif"
            font-size="${subFontSize}" font-weight="600"
            fill="#F7EBD3" fill-opacity="0.95" letter-spacing="${isHindi ? '0' : '0.8'}">${sourceLineText}</text>

      ${editorialOverlaySvg}

      <!-- Subtle Handle Watermark -->
      ${isLandscape ? `
      <text x="${width - padX}" y="${footerY}" text-anchor="end"
            font-family="Noto Sans Display, Noto Sans Devanagari, Noto Sans, sans-serif"
            font-size="${footerFontSize}" font-weight="600"
            fill="#F7EFE0" fill-opacity="0.72" letter-spacing="1.4"
            filter="url(#softGlow)">${handle}</text>
      ` : `
      <rect x="${Math.round(width * 0.40)}" y="${footerY - Math.round(height * 0.018)}"
            width="${Math.round(width * 0.20)}" height="1.2" fill="url(#goldLine)" />
      <text x="${Math.round(width * 0.50)}" y="${footerY}" text-anchor="middle"
            font-family="Noto Sans Display, Noto Sans Devanagari, Noto Sans, sans-serif"
            font-size="${footerFontSize}" font-weight="600"
            fill="#F7EFE0" fill-opacity="0.86" letter-spacing="1.6"
            filter="url(#softGlow)">${handle}</text>
      `}

      ${includeProgressBar ? `
      <rect x="${padX}" y="${barY}" width="${barW}" height="3" rx="2" fill="rgba(255,255,255,0.20)" />
      <rect x="${padX}" y="${barY}" width="${Math.max(12, Math.round(barW * progress))}" height="3" rx="2" fill="${theme.highlightColor}" />
      ` : ''}
    </svg>
  `);

  return sharp(svg).png().toBuffer();
}

/**
 * Renders ONLY a single crisp kinetic caption beat with a tightly-fitted dark readability pill.
 * Adapts cleanly to both 16:9 YouTube landscape (lower third) and 9:16 vertical Shorts safe zone.
 */
export async function renderMbCaptionBeatPng(params: {
  text: string;
  highlightWords: string[];
  themeId: MBMoodThemeId;
  isHook: boolean;
  width?: number;
  height?: number;
}): Promise<Buffer> {
  const width = params.width || 1920;
  const height = params.height || 1080;
  const isLandscape = width > height;
  const theme = MB_MOOD_THEMES[params.themeId] || MB_MOOD_THEMES.wallstreet_obsidian;

  const highlightSet = new Set(
    (params.highlightWords || []).map((w) => w.replace(/[^\p{L}\p{M}\p{N}]/gu, '').toLowerCase()).filter(Boolean)
  );
  const cleanText = (params.text || '').replace(/\s+/g, ' ').trim();
  const isHindi = /[\u0900-\u097F]/.test(cleanText);
  const maxChars = isLandscape ? 42 : 22;
  const lines = wrapCaptionLines(cleanText, maxChars).slice(0, isLandscape ? 2 : 3);
  const fontSize = Math.round(
    isLandscape
      ? height * (params.isHook ? 0.046 : 0.041)
      : width * (params.isHook ? (lines.length >= 3 ? 0.052 : 0.056) : 0.049)
  );
  const lineHeight = Math.round(fontSize * 1.28);

  // Lower-third placement for 16:9 YouTube; Shorts safe zone for 9:16
  const captionCenterY = Math.round(height * (isLandscape ? 0.855 : 0.725));
  const blockH = lines.length * lineHeight;
  const topLineBaselineY = Math.round(captionCenterY - blockH / 2 + fontSize * 0.88);
  const centerX = Math.round(width * 0.50);

  // Measure actual visual width (ignoring Devanagari combining matras) so pill hugs text tightly
  const maxLinePx = Math.max(fontSize * 3, ...lines.map((l) => estimateVisualTextWidth(l, fontSize, isHindi)));
  const padH = Math.round(fontSize * 0.82);
  const padTop = Math.round(fontSize * 0.44);
  const padBot = Math.round(fontSize * 0.36);
  const pillW = Math.min(Math.round(width * (isLandscape ? 0.86 : 0.88)), maxLinePx + padH * 2);
  const pillH = Math.round(blockH + padTop + padBot);
  const pillX = Math.round(centerX - pillW / 2);
  const pillY = Math.round(captionCenterY - blockH / 2 - padTop);

  const captionSvgLines = lines
    .map((line, lineIdx) => {
      const y = topLineBaselineY + lineIdx * lineHeight;
      const tspans = buildSpacedCaptionTspans(line, highlightSet, theme.highlightColor, '#FFFBF2');
      return `
        <text x="${centerX}" y="${y}" text-anchor="middle" xml:space="preserve"
              font-family="Noto Sans Devanagari, Noto Sans Display, Noto Sans, Liberation Sans, sans-serif"
              font-size="${fontSize}" letter-spacing="0"
              stroke="rgba(4,5,8,0.88)" stroke-width="${Math.max(4, Math.round(fontSize * 0.09))}"
              stroke-linejoin="round" paint-order="stroke fill"
              filter="url(#textShadow)">${tspans}</text>
      `;
    })
    .join('\n');

  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <filter id="textShadow" x="-15%" y="-15%" width="130%" height="145%">
          <feDropShadow dx="0" dy="3" stdDeviation="5" flood-color="#000000" flood-opacity="0.88" />
        </filter>
      </defs>
      <rect x="${pillX}" y="${pillY}" width="${pillW}" height="${pillH}" rx="${Math.round(fontSize * 0.34)}" ry="${Math.round(fontSize * 0.34)}"
            fill="rgba(7,9,15,0.72)" stroke="${theme.highlightColor}" stroke-opacity="0.26" stroke-width="1.2" />
      ${captionSvgLines}
    </svg>
  `);

  return sharp(svg).png().toBuffer();
}

/**
 * Generates a dedicated high-CTR YouTube cover thumbnail:
 * - 16:9 landscape (1920x1080 / 1280x720): Split editorial documentary layout (dark left text panel
 *   with bold headline + brass rule + year badge seamlessly feathered into the crisp photo on the right).
 * - 9:16 vertical (1080x1920): Clean bottom-weighted cover card with tight badges and strong dark scrim.
 */
export async function renderMbCoverThumbnailPng(params: {
  assetPath: string;
  headline: string;
  highlightWords?: string[];
  epic: MBEpic;
  sourceType?: MBSourceType;
  sourceRef?: string;
  yearTag?: string;
  themeId: MBMoodThemeId;
  cropPreset?: MBCropPreset;
  language?: 'hi' | 'hinglish';
  brandWordmark?: string;
  brandHandle?: string;
  width?: number;
  height?: number;
}): Promise<Buffer> {
  const width = params.width || 1920;
  const height = params.height || 1080;
  const isLandscape = width > height;
  const theme = MB_MOOD_THEMES[params.themeId] || MB_MOOD_THEMES.wallstreet_obsidian;
  const isHindi = params.language !== 'hinglish';
  const requestedWm = (params.brandWordmark || '').trim();
  const isLegacyWm = !requestedWm || /^(arth\s*rahasya|arth\s*studio|mb\s*rahasya)$/i.test(requestedWm);
  const rawWordmark = (isLegacyWm ? MB_BRAND_DEFAULTS.wordmark : requestedWm).toUpperCase().trim();
  const isWordmarkDevanagari = /[\u0900-\u097F]/.test(rawWordmark);
  const handle = escapeXml(
    !params.brandHandle || /arth\s*rahasya/i.test(params.brandHandle)
      ? MB_BRAND_DEFAULTS.handle
      : params.brandHandle
  );
  const epicLabel = isHindi ? MB_EPIC_LABELS_HI[params.epic] : MB_EPIC_LABELS[params.epic].toUpperCase();
  const yearTag = (params.yearTag || '').trim();
  const cleanHeadline = (params.headline || '').replace(/\s+/g, ' ').trim();
  const highlightSet = new Set(
    (params.highlightWords || []).map((w) => w.replace(/[^\p{L}\p{M}\p{N}]/gu, '').toLowerCase()).filter(Boolean)
  );

  const cropSpec = MB_CROP_PRESETS[(params.cropPreset || 'full') as MBCropPreset] || MB_CROP_PRESETS.full;
  const scale = Math.max(1.0, Math.min(1.18, cropSpec.zoom));
  const scaledW = Math.round(width * scale);
  const scaledH = Math.round(height * scale);
  const left = Math.max(0, Math.min(scaledW - width, Math.round((scaledW - width) * (isLandscape ? 0.72 : cropSpec.gravityX))));
  const top = Math.max(0, Math.min(scaledH - height, Math.round((scaledH - height) * cropSpec.gravityY)));

  const baseBuf = await sharp(params.assetPath)
    .resize(scaledW, scaledH, { fit: 'cover', position: isLandscape ? 'right' : 'center', kernel: 'lanczos3' })
    .extract({ left, top, width, height })
    .linear(1.12, -8)
    .modulate({ saturation: 1.15, brightness: 0.96 })
    .sharpen({ sigma: 0.9, m1: 0.75, m2: 1.7 })
    .toBuffer();

  if (isLandscape) {
    const padX = Math.round(width * 0.055);
    const topY = Math.round(height * 0.085);
    const wmFont = Math.round(height * (rawWordmark.length > 20 ? 0.023 : 0.032));
    const wmH = Math.round(wmFont * 1.9);
    const wmW = estimateWordmarkBoxWidth(rawWordmark, wmFont, isWordmarkDevanagari);
    const tickW = Math.max(4, Math.round(wmFont * 0.14));

    const lines = wrapCaptionLines(cleanHeadline, 18).slice(0, 3);
    const fontSize = Math.round(height * (lines.length >= 3 ? 0.088 : 0.102));
    const lineHeight = Math.round(fontSize * 1.24);
    const blockH = lines.length * lineHeight;
    const headlineStartY = Math.round(height * 0.56) - Math.round(blockH / 2) + Math.round(fontSize * 0.85);
    const kickerY = headlineStartY - Math.round(fontSize * 1.05);
    const eyebrowText = escapeXml(yearTag ? `${epicLabel}  •  ${yearTag}` : epicLabel);

    const headlineSvg = lines
      .map((line, idx) => {
        const y = headlineStartY + idx * lineHeight;
        const tspans = buildSpacedCaptionTspans(line, highlightSet, theme.highlightColor, '#FFFDF7');
        return `
          <text x="${padX}" y="${y}" text-anchor="start" xml:space="preserve"
                font-family="Noto Sans Devanagari, Noto Sans Display, Noto Sans, sans-serif"
                font-size="${fontSize}" letter-spacing="0"
                stroke="rgba(5,7,12,0.85)" stroke-width="${Math.max(5, Math.round(fontSize * 0.07))}"
                stroke-linejoin="round" paint-order="stroke fill"
                filter="url(#thumbShadow)">${tspans}</text>
        `;
      })
      .join('\n');

    const ruleY = headlineStartY + (lines.length - 1) * lineHeight + Math.round(fontSize * 0.52);

    const svg = Buffer.from(`
      <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="leftSplit" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#070A12" stop-opacity="0.97" />
            <stop offset="38%" stop-color="#090D18" stop-opacity="0.92" />
            <stop offset="60%" stop-color="#090D18" stop-opacity="0.60" />
            <stop offset="80%" stop-color="#090D18" stop-opacity="0.12" />
            <stop offset="100%" stop-color="#090D18" stop-opacity="0.06" />
          </linearGradient>
          <linearGradient id="edgeBottom" x1="0" y1="0" x2="0" y2="1">
            <stop offset="72%" stop-color="#05070C" stop-opacity="0" />
            <stop offset="100%" stop-color="#05070C" stop-opacity="0.72" />
          </linearGradient>
          <filter id="thumbShadow" x="-15%" y="-15%" width="130%" height="145%">
            <feDropShadow dx="0" dy="5" stdDeviation="10" flood-color="#000000" flood-opacity="0.88" />
          </filter>
        </defs>
        <rect width="${width}" height="${height}" fill="url(#leftSplit)" />
        <rect width="${width}" height="${height}" fill="url(#edgeBottom)" />
        <rect x="0" y="0" width="12" height="${height}" fill="${theme.accentColor}" />

        <!-- Top-Left Brand Badge -->
        <rect x="${padX}" y="${topY}" rx="8" ry="8" width="${wmW}" height="${wmH}"
              fill="rgba(12,16,28,0.88)" stroke="${theme.highlightColor}" stroke-opacity="0.65" stroke-width="1.6" />
        <rect x="${padX + Math.round(wmFont * 0.56)}" y="${topY + Math.round(wmH * 0.25)}" width="${tickW}" height="${Math.round(wmH * 0.50)}" rx="2" fill="${theme.highlightColor}" />
        <text x="${padX + Math.round(wmFont * 0.56) + tickW + Math.round(wmFont * 0.44)}" y="${topY + Math.round(wmH * 0.67)}"
              font-family="${isWordmarkDevanagari ? 'Noto Sans Devanagari, Noto Serif Display, sans-serif' : 'Noto Sans Display, Noto Sans, sans-serif'}"
              font-size="${wmFont}" font-weight="700" fill="#FFF8EA" letter-spacing="${isWordmarkDevanagari ? '0' : '0.8'}">${escapeXml(rawWordmark)}</text>

        <!-- Eyebrow -->
        <text x="${padX}" y="${kickerY}" text-anchor="start"
              font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif"
              font-size="${Math.round(height * 0.030)}" font-weight="700"
              fill="${theme.highlightColor}" letter-spacing="${isHindi ? '0' : '1.4'}">${eyebrowText}</text>

        <!-- Bold Left-Aligned Hero Headline -->
        ${headlineSvg}

        <!-- Brass Divider + Channel Handle -->
        <rect x="${padX}" y="${ruleY}" width="${Math.round(width * 0.14)}" height="5" rx="2.5" fill="${theme.highlightColor}" />
        <text x="${padX}" y="${ruleY + Math.round(height * 0.056)}" text-anchor="start"
              font-family="Noto Sans Display, Noto Sans, sans-serif"
              font-size="${Math.round(height * 0.026)}" font-weight="700"
              fill="#E2E8F0" fill-opacity="0.90" letter-spacing="2.0">${handle}</text>
      </svg>
    `);

    return sharp(baseBuf)
      .composite([{ input: svg, top: 0, left: 0 }])
      .jpeg({ quality: 92, mozjpeg: true })
      .toBuffer();
  }

  // 9:16 Vertical Cover Fallback
  const srcRaw = isHindi ? formatSourceBadgeHi(params.sourceType, params.sourceRef).replace(/^स्रोत:\s*/u, '').trim() : '';
  const kickerText = escapeXml(srcRaw ? `${epicLabel}  •  ${srcRaw}` : epicLabel);
  const lines = wrapCaptionLines(cleanHeadline, 16).slice(0, 3);
  const fontSize = Math.round(width * (lines.length >= 3 ? 0.070 : 0.078));
  const lineHeight = Math.round(fontSize * 1.24);
  const centerX = Math.round(width * 0.50);
  const headlineBlockH = lines.length * lineHeight;
  const headlineStartY = Math.round(height * 0.74) - Math.round((headlineBlockH - lineHeight) / 2);

  const headlineSvg = lines
    .map((line, idx) => {
      const y = headlineStartY + idx * lineHeight;
      const tspans = buildSpacedCaptionTspans(line, highlightSet, theme.highlightColor, '#FFFBF2');
      return `
        <text x="${centerX}" y="${y}" text-anchor="middle" xml:space="preserve"
              font-family="Noto Sans Devanagari, Noto Sans Display, Noto Sans, sans-serif"
              font-size="${fontSize}" letter-spacing="0"
              stroke="rgba(4,3,2,0.92)" stroke-width="${Math.max(8, Math.round(fontSize * 0.12))}"
              stroke-linejoin="round" paint-order="stroke fill"
              filter="url(#heroShadow)">${tspans}</text>
      `;
    })
    .join('\n');

  const padX = Math.round(width * 0.06);
  const topY = Math.round(height * 0.055);
  const badgeH = Math.round(height * 0.034);
  const wmFont = Math.round(width * (rawWordmark.length > 20 ? 0.020 : 0.026));
  const wmBoxW = estimateWordmarkBoxWidth(rawWordmark, wmFont, isWordmarkDevanagari);
  const kickerY = headlineStartY - Math.round(fontSize * 1.15);

  const svg = Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="covTop" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#050608" stop-opacity="0.65" />
          <stop offset="18%" stop-color="#050608" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="covBot" x1="0" y1="0" x2="0" y2="1">
          <stop offset="44%" stop-color="#050608" stop-opacity="0" />
          <stop offset="68%" stop-color="#050608" stop-opacity="0.68" />
          <stop offset="100%" stop-color="#040507" stop-opacity="0.92" />
        </linearGradient>
        <filter id="heroShadow" x="-15%" y="-15%" width="130%" height="145%">
          <feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#000000" flood-opacity="0.94" />
        </filter>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#covTop)" />
      <rect width="${width}" height="${height}" fill="url(#covBot)" />

      <rect x="${padX}" y="${topY}" rx="9" ry="9" width="${wmBoxW}" height="${badgeH}"
            fill="rgba(8,10,16,0.74)" stroke="${theme.highlightColor}" stroke-opacity="0.60" stroke-width="1.5" />
      <rect x="${padX + 14}" y="${topY + Math.round(badgeH * 0.26)}" width="4" height="${Math.round(badgeH * 0.48)}" rx="2" fill="${theme.highlightColor}" />
      <text x="${padX + 30}" y="${topY + Math.round(badgeH * 0.68)}"
            font-family="${isWordmarkDevanagari ? 'Noto Sans Devanagari, Noto Serif Display, sans-serif' : 'Noto Sans Display, Noto Sans, sans-serif'}"
            font-size="${wmFont}" font-weight="700" fill="#FFF8EA" letter-spacing="${isWordmarkDevanagari ? '0' : '0.8'}">${escapeXml(rawWordmark)}</text>

      <text x="${centerX}" y="${kickerY}" text-anchor="middle"
            font-family="Noto Sans Devanagari, Noto Sans Display, sans-serif"
            font-size="${Math.round(width * 0.023)}" font-weight="700"
            fill="${theme.highlightColor}" filter="url(#heroShadow)">${kickerText}</text>

      ${headlineSvg}

      <text x="${centerX}" y="${Math.round(height * 0.885)}" text-anchor="middle"
            font-family="Noto Sans Display, Noto Sans, sans-serif"
            font-size="${Math.round(width * 0.024)}" font-weight="700"
            fill="#F7EFE0" fill-opacity="0.90" letter-spacing="2.0"
            filter="url(#heroShadow)">${handle}</text>
    </svg>
  `);

  return sharp(baseBuf)
    .composite([{ input: svg, top: 0, left: 0 }])
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer();
}

/**
 * Combined locked overlay PNG (chrome + caption) used for instant static previews.
 */
export async function renderMbCaptionOverlayPng(params: {
  scene: MBSceneBeat;
  epic: MBEpic;
  pillar: MBPillar;
  themeId: MBMoodThemeId;
  sceneCount: number;
  language?: 'hi' | 'hinglish';
  sourceType?: MBSourceType;
  sourceRef?: string;
  width?: number;
  height?: number;
  brandWordmark?: string;
  brandHandle?: string;
}): Promise<Buffer> {
  const width = params.width || 1080;
  const height = params.height || 1920;
  const resolvedTheme =
    MB_MOOD_THEMES[params.scene.moodTheme]?.id || MB_MOOD_THEMES[params.themeId]?.id || 'wallstreet_obsidian';
  const isHook = params.scene.sceneIndex === 0 || params.scene.role === 'hook';

  const [chromeBuf, captionBuf] = await Promise.all([
    renderMbChromeOverlayPng({
      sceneIndex: params.scene.sceneIndex,
      role: params.scene.role,
      epic: params.epic,
      pillar: params.pillar,
      themeId: resolvedTheme,
      sceneCount: params.sceneCount,
      language: params.language,
      sourceType: params.sourceType,
      sourceRef: params.sourceRef,
      width,
      height,
      brandWordmark: params.brandWordmark,
      brandHandle: params.brandHandle,
    }),
    renderMbCaptionBeatPng({
      text: params.scene.onScreenCaption || params.scene.narrationLine || '',
      highlightWords: params.scene.captionHighlightWords || [],
      themeId: resolvedTheme,
      isHook,
      width,
      height,
    }),
  ]);

  return sharp(chromeBuf)
    .composite([{ input: captionBuf, top: 0, left: 0 }])
    .png()
    .toBuffer();
}

/**
 * Generates a VERTICALLY SEAMLESS double-height ember/dust sprite (width x 2*height)
 * so scrolling y = -mod(t*speed, height) loops forever with ZERO gap or pop seam!
 */
export async function renderMbEmberTilePng(
  width = 1080,
  height = 1920,
  color = '#FBBF24',
  seed = 7,
  layer: 'far' | 'near' = 'far'
): Promise<Buffer> {
  const count = layer === 'far' ? 30 : 14;
  const circles: string[] = [];
  for (let i = 0; i < count; i++) {
    const h = Math.sin(seed * 41.3 + i * 29.7) * 43758.5453;
    const fx = h - Math.floor(h);
    const h2 = Math.sin(seed * 23.1 + i * 53.9) * 29431.1234;
    const fy = h2 - Math.floor(h2);
    const cx = Math.round(fx * width);
    const cy = Math.round(fy * height);
    const r =
      layer === 'near'
        ? (i % 3 === 0 ? 7.5 : 4.8).toFixed(1)
        : (i % 5 === 0 ? 4.2 : i % 3 === 0 ? 2.8 : 1.7).toFixed(1);
    const opacity =
      layer === 'near'
        ? (i % 3 === 0 ? 0.24 : 0.16).toFixed(2)
        : (i % 5 === 0 ? 0.36 : i % 3 === 0 ? 0.25 : 0.16).toFixed(2);
    // Duplicate particle at y and y + height for mathematically seamless vertical wrap!
    circles.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" fill-opacity="${opacity}" />`);
    circles.push(`<circle cx="${cx}" cy="${cy + height}" r="${r}" fill="${color}" fill-opacity="${opacity}" />`);
  }
  const blurSigma = layer === 'near' ? 3.8 : 1.8;
  const svg = Buffer.from(`
    <svg width="${width}" height="${height * 2}" viewBox="0 0 ${width} ${height * 2}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <filter id="emberBlur" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="${blurSigma}" />
        </filter>
      </defs>
      <g filter="url(#emberBlur)">
        ${circles.join('')}
      </g>
    </svg>
  `);
  return sharp(svg).png().toBuffer();
}

export async function renderMbEmberLayerPng(width = 1080, height = 1920, color = '#FBBF24', seed = 7): Promise<Buffer> {
  return renderMbEmberTilePng(width, height, color, seed, 'far');
}

/**
 * Renders a full-bleed 9:16 preview PNG matching the exact composited video frame (art + locked overlay).
 */
export async function renderMbSceneFramePng(params: {
  scene: MBSceneBeat;
  assetPath: string;
  epic: MBEpic;
  pillar: MBPillar;
  themeId: MBMoodThemeId;
  sceneCount: number;
  language?: 'hi' | 'hinglish';
  sourceType?: MBSourceType;
  sourceRef?: string;
  width?: number;
  height?: number;
  brandWordmark?: string;
  brandHandle?: string;
}): Promise<Buffer> {
  const width = params.width || 1080;
  const height = params.height || 1920;
  const [backdrop, overlay] = await Promise.all([
    renderMbArtBackdropPng({
      assetPath: params.assetPath,
      cropPreset: params.scene.cropPreset,
      moodTheme: params.scene.moodTheme || params.themeId,
      width,
      height,
      oversample: 1,
    }),
    renderMbCaptionOverlayPng({
      scene: params.scene,
      epic: params.epic,
      pillar: params.pillar,
      themeId: params.themeId,
      sceneCount: params.sceneCount,
      language: params.language,
      sourceType: params.sourceType,
      sourceRef: params.sourceRef,
      width,
      height,
      brandWordmark: params.brandWordmark,
      brandHandle: params.brandHandle,
    }),
  ]);

  return sharp(backdrop)
    .composite([{ input: overlay, top: 0, left: 0 }])
    .png()
    .toBuffer();
}
