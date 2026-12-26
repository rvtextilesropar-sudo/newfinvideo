import crypto from 'crypto';
import dns from 'dns/promises';
import fs from 'fs';
import net from 'net';
import path from 'path';
import sharp from 'sharp';
import { config } from '../config';
import { decryptCredentialPayload, encryptCredentialPayload } from '../core/crypto_vault';
import type { AppDb } from '../db/app_db';
import { maskSecretHint } from './maya_tts_client';

export const DEFAULT_FLUX_KLEIN_URL = 'https://405a280c8edbff5e1e.gradio.live';

export type FluxAuthHeaderMode = 'auto' | 'bearer' | 'x_api_key' | 'none';

export interface EffectiveFluxKleinConfig {
  url: string;
  apiKey: string;
  hasApiKey: boolean;
  maskedKeyHint: string;
  authHeaderMode: FluxAuthHeaderMode;
  source: 'database' | 'env' | 'default';
}

export interface PublicFluxKleinConfig {
  url: string;
  hasApiKey: boolean;
  maskedKeyHint: string;
  authHeaderMode: FluxAuthHeaderMode;
  source: 'database' | 'env' | 'default';
}

export interface FluxProbeResult {
  reachable: boolean;
  ok: boolean;
  gradioVersion: string | null;
  apiPrefix: string;
  hasGenerateT2i: boolean;
  endpoints: string[];
  latencyMs: number;
  statusText: string;
  httpStatus: number | null;
}

export interface FluxGenerateRequest {
  prompt: string;
  negativePrompt?: string;
  width?: number;
  height?: number;
  steps?: number;
  cfg?: number;
  sampler?: string;
  scheduler?: string;
  denoise?: number;
  seed?: number;
  stylePreset?: string;
}

export interface FluxGeneratedImageRecord {
  id: number;
  imageKey: string;
  prompt: string;
  negativePrompt: string;
  width: number;
  height: number;
  steps: number;
  cfg: number;
  sampler: string;
  scheduler: string;
  denoise: number;
  seed: number;
  resolvedSeed: string | null;
  stylePreset: string;
  fileSizeBytes: number;
  durationMs: number;
  gradioEndpoint: string;
  metaMarkdown: string;
  imageUrl: string;
  createdAt: string;
}

const STYLE_PROMPT_SUFFIXES: Record<string, string> = {
  'Cinematic 35mm film': 'cinematic 35mm film photography, anamorphic lens, natural grain, moody chiaroscuro lighting',
  'Cyberpunk neon': 'cyberpunk neon lighting, rain-slicked reflections, atmospheric volumetric fog, high contrast',
  'Hyperrealistic studio portrait': 'hyperrealistic studio portrait, crisp catchlights, soft key light, 85mm f/1.4 shallow depth of field',
  'Editorial fashion': 'high-fashion editorial photography, crisp architectural lighting, textured fabrics, magazine cover grade',
  '90s retro cel anime': '1990s retro cel anime aesthetic, hand-painted background art, expressive linework, warm analog colors',
  'Dark fantasy gothic': 'dark fantasy gothic art, towering cathedral stone shadows, dramatic torchlight, oil-painted texture',
};

function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = ipRaw.replace(/^\[|\]$/g, '').toLowerCase();
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast/reserved
    return false;
  }
  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(ip.slice(7));
    }
    if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true;
    }
    return false;
  }
  return true;
}

export function normalizeGradioBaseUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return null;
  }
  if (net.isIP(host) && isPrivateOrReservedIp(host)) {
    return null;
  }
  return parsed.origin;
}

export async function assertSafeOutboundUrl(rawUrl: string): Promise<URL> {
  const normalized = normalizeGradioBaseUrl(rawUrl);
  if (!normalized) {
    throw new Error('Invalid or restricted Gradio API URL. Must be a public http:// or https:// endpoint.');
  }
  const parsed = new URL(rawUrl);
  const host = parsed.hostname.toLowerCase();
  if (!net.isIP(host)) {
    try {
      const records = await dns.lookup(host, { all: true });
      if (!records.length || records.some((rec) => isPrivateOrReservedIp(rec.address))) {
        throw new Error('Endpoint resolves to a restricted or non-public network address.');
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('restricted')) throw err;
      throw new Error(`Could not resolve remote API host (${host}). Check your internet or Kaggle tunnel URL.`);
    }
  }
  return parsed;
}

function readEnvClean(key: string): string {
  return (process.env[key] || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim();
}

export function buildGradioAuthHeaders(
  apiKey: string,
  mode: FluxAuthHeaderMode = 'auto',
  extraHeaders: Record<string, string> = {}
): Record<string, string> {
  const headers: Record<string, string> = { ...extraHeaders };
  const cleanKey = apiKey.trim();
  if (!cleanKey || mode === 'none') {
    return headers;
  }
  if (mode === 'bearer') {
    headers['Authorization'] = `Bearer ${cleanKey}`;
  } else if (mode === 'x_api_key') {
    headers['X-API-Key'] = cleanKey;
  } else {
    headers['Authorization'] = `Bearer ${cleanKey}`;
    headers['X-API-Key'] = cleanKey;
  }
  return headers;
}

export async function ensureFluxTable(db: AppDb): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS flux_generated_images (
      id BIGSERIAL PRIMARY KEY,
      image_key TEXT NOT NULL UNIQUE,
      prompt TEXT NOT NULL,
      negative_prompt TEXT NOT NULL DEFAULT '',
      width INTEGER NOT NULL DEFAULT 1024,
      height INTEGER NOT NULL DEFAULT 1024,
      steps INTEGER NOT NULL DEFAULT 16,
      cfg DOUBLE PRECISION NOT NULL DEFAULT 1,
      sampler TEXT NOT NULL DEFAULT 'euler',
      scheduler TEXT NOT NULL DEFAULT 'simple',
      denoise DOUBLE PRECISION NOT NULL DEFAULT 1,
      seed INTEGER NOT NULL DEFAULT -1,
      resolved_seed TEXT,
      style_preset TEXT NOT NULL DEFAULT 'None (raw prompt)',
      file_path TEXT NOT NULL,
      file_size_bytes BIGINT NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      gradio_endpoint TEXT NOT NULL,
      meta_markdown TEXT NOT NULL DEFAULT '',
      created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_flux_generated_images_created ON flux_generated_images (created_at DESC);
  `);
}

export async function getEffectiveFluxKleinConfig(db?: AppDb | null): Promise<EffectiveFluxKleinConfig> {
  const envUrl = normalizeGradioBaseUrl(readEnvClean('FLUX_KLEIN_API_URL') || readEnvClean('GRADIO_API_URL')) || '';
  const envKey = readEnvClean('FLUX_KLEIN_API_KEY') || readEnvClean('GRADIO_API_KEY') || '';

  let dbUrl = '';
  let dbKey = '';
  let dbAuthMode: FluxAuthHeaderMode = 'auto';

  if (db) {
    try {
      const row = await db.get<{ value: string }>(`SELECT value FROM app_settings WHERE key = 'flux_klein' LIMIT 1`);
      if (row?.value) {
        const parsed = JSON.parse(row.value) as Record<string, unknown>;
        if (typeof parsed.url === 'string') {
          dbUrl = normalizeGradioBaseUrl(parsed.url) || '';
        }
        if (
          parsed.authHeaderMode === 'auto' ||
          parsed.authHeaderMode === 'bearer' ||
          parsed.authHeaderMode === 'x_api_key' ||
          parsed.authHeaderMode === 'none'
        ) {
          dbAuthMode = parsed.authHeaderMode;
        }
        if (typeof parsed.apiKeyEncrypted === 'string' && parsed.apiKeyEncrypted.trim()) {
          try {
            const dec = decryptCredentialPayload(parsed.apiKeyEncrypted);
            if (typeof dec.apiKey === 'string') dbKey = dec.apiKey.trim();
          } catch {
            // Ignore rotated ephemeral key ciphertext
          }
        }
      }
    } catch {
      // Ignore lookup failures and fall back cleanly
    }
  }

  const resolvedUrl = dbUrl || envUrl || DEFAULT_FLUX_KLEIN_URL;
  const resolvedKey = dbKey || envKey;
  const source: EffectiveFluxKleinConfig['source'] = dbUrl || dbKey ? 'database' : envUrl || envKey ? 'env' : 'default';

  return {
    url: resolvedUrl,
    apiKey: resolvedKey,
    hasApiKey: Boolean(resolvedKey),
    maskedKeyHint: maskSecretHint(resolvedKey),
    authHeaderMode: dbAuthMode,
    source,
  };
}

export function toPublicFluxKleinConfig(cfg: EffectiveFluxKleinConfig): PublicFluxKleinConfig {
  return {
    url: cfg.url,
    hasApiKey: cfg.hasApiKey,
    maskedKeyHint: cfg.maskedKeyHint,
    authHeaderMode: cfg.authHeaderMode,
    source: cfg.source,
  };
}

export async function saveFluxKleinConfig(
  db: AppDb,
  params: {
    url: string;
    apiKey?: string;
    clearApiKey?: boolean;
    authHeaderMode?: FluxAuthHeaderMode;
  }
): Promise<PublicFluxKleinConfig> {
  await assertSafeOutboundUrl(params.url);
  const normalizedUrl = normalizeGradioBaseUrl(params.url);
  if (!normalizedUrl) {
    throw new Error('Invalid Kaggle Gradio URL.');
  }

  const row = await db.get<{ value: string }>(`SELECT value FROM app_settings WHERE key = 'flux_klein' LIMIT 1`);
  let existing: Record<string, unknown> = {};
  if (row?.value) {
    try {
      existing = JSON.parse(row.value) as Record<string, unknown>;
    } catch {
      existing = {};
    }
  }

  const nextSettings: Record<string, unknown> = {
    ...existing,
    url: normalizedUrl,
    authHeaderMode: params.authHeaderMode || existing.authHeaderMode || 'auto',
  };

  if (params.clearApiKey) {
    delete nextSettings.apiKeyEncrypted;
  } else if (typeof params.apiKey === 'string' && params.apiKey.trim().length > 0) {
    nextSettings.apiKeyEncrypted = encryptCredentialPayload({ apiKey: params.apiKey.trim() });
  }

  await db.run(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ('flux_klein', ?, NOW())
     ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    JSON.stringify(nextSettings)
  );

  const effective = await getEffectiveFluxKleinConfig(db);
  return toPublicFluxKleinConfig(effective);
}

interface GradioComponentSpec {
  id: number;
  type?: string;
  props?: {
    label?: string;
    value?: unknown;
    name?: string;
  };
}

interface GradioDependencySpec {
  id: number;
  api_name?: string | null;
  inputs?: number[];
  outputs?: number[];
  targets?: Array<[number, string]>;
}

async function detectGradioMetadata(
  baseOrigin: string,
  apiKey: string,
  authHeaderMode: FluxAuthHeaderMode,
  timeoutMs = 10_000
): Promise<{
  apiPrefix: string;
  version: string | null;
  endpoints: string[];
  httpStatus: number | null;
  generateDep: GradioDependencySpec | null;
  componentsById: Map<number, GradioComponentSpec>;
}> {
  const headers = buildGradioAuthHeaders(apiKey, authHeaderMode, { accept: 'application/json' });
  let apiPrefix = '/gradio_api';
  let version: string | null = null;
  let lastStatus: number | null = null;
  let generateDep: GradioDependencySpec | null = null;
  const componentsById = new Map<number, GradioComponentSpec>();

  const cfgController = new AbortController();
  const cfgTimer = setTimeout(() => cfgController.abort(), timeoutMs);
  try {
    const cfgRes = await fetch(`${baseOrigin}/config`, { headers, redirect: 'error', signal: cfgController.signal });
    lastStatus = cfgRes.status;
    if (cfgRes.status === 401 || cfgRes.status === 403) {
      throw new Error(`Gradio API rejected request (${cfgRes.status} Unauthorized). Configure or verify your API key.`);
    }
    if (cfgRes.ok) {
      const cfgJson = (await cfgRes.json().catch(() => null)) as {
        version?: unknown;
        api_prefix?: unknown;
        components?: GradioComponentSpec[];
        dependencies?: GradioDependencySpec[];
      } | null;
      if (cfgJson) {
        if (typeof cfgJson.version === 'string') version = cfgJson.version;
        if (typeof cfgJson.api_prefix === 'string') apiPrefix = cfgJson.api_prefix;
        for (const comp of cfgJson.components || []) {
          if (comp && typeof comp.id === 'number') {
            componentsById.set(comp.id, comp);
          }
        }
        generateDep =
          (cfgJson.dependencies || []).find(
            (d) => d && (d.api_name === 'generate_t2i' || d.api_name === '/generate_t2i')
          ) || null;
      }
    }
  } finally {
    clearTimeout(cfgTimer);
  }

  for (const prefixCandidate of Array.from(new Set([apiPrefix, '/gradio_api', '']))) {
    const infoUrl = `${baseOrigin}${prefixCandidate}/info`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(infoUrl, { headers, redirect: 'error', signal: controller.signal });
      lastStatus = res.status;
      if (res.status === 401 || res.status === 403) {
        throw new Error(`Gradio API returned HTTP ${res.status} Unauthorized.`);
      }
      if (res.ok) {
        const infoJson = (await res.json().catch(() => null)) as {
          named_endpoints?: Record<string, unknown>;
        } | null;
        const endpoints = Object.keys(infoJson?.named_endpoints || {});
        return {
          apiPrefix: prefixCandidate,
          version,
          endpoints,
          httpStatus: res.status,
          generateDep,
          componentsById,
        };
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('Unauthorized')) throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    apiPrefix,
    version,
    endpoints: [],
    httpStatus: lastStatus,
    generateDep,
    componentsById,
  };
}

export async function probeFluxKleinApi(
  baseUrl: string,
  apiKey = '',
  authHeaderMode: FluxAuthHeaderMode = 'auto'
): Promise<FluxProbeResult> {
  const startedAt = Date.now();
  try {
    const safeUrl = await assertSafeOutboundUrl(baseUrl);
    const meta = await detectGradioMetadata(safeUrl.origin, apiKey, authHeaderMode, 10_000);
    const hasT2i = meta.endpoints.includes('/generate_t2i');
    const ok = Boolean(meta.httpStatus && meta.httpStatus >= 200 && meta.httpStatus < 400);
    return {
      reachable: ok,
      ok,
      gradioVersion: meta.version,
      apiPrefix: meta.apiPrefix,
      hasGenerateT2i: hasT2i,
      endpoints: meta.endpoints,
      latencyMs: Date.now() - startedAt,
      statusText: ok
        ? hasT2i
          ? `Connected (${meta.version ? `Gradio ${meta.version}` : 'Gradio API'}) — /generate_t2i ready`
          : `Connected (${meta.endpoints.length} endpoints detected)`
        : `Endpoint returned HTTP ${meta.httpStatus ?? 'unreachable'} — ensure Kaggle Gradio session is running`,
      httpStatus: meta.httpStatus,
    };
  } catch (err) {
    return {
      reachable: false,
      ok: false,
      gradioVersion: null,
      apiPrefix: '/gradio_api',
      hasGenerateT2i: false,
      endpoints: [],
      latencyMs: Date.now() - startedAt,
      statusText: err instanceof Error ? err.message : 'Unable to reach Gradio API',
      httpStatus: null,
    };
  }
}

export interface ParsedSseEvent {
  event: string;
  data: string;
}

export function parseGradioSseOutput(rawSseText: string): unknown[] {
  const blocks = rawSseText.replace(/\r\n/g, '\n').split('\n\n');
  let lastCompleteData: unknown[] | null = null;
  let lastErrorMsg: string | null = null;

  for (const block of blocks) {
    if (!block.trim()) continue;
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    const rawData = dataLines.join('\n').trim();
    if (eventName === 'error') {
      if (rawData && rawData !== 'null') {
        try {
          const parsedErr = JSON.parse(rawData) as { message?: string; error?: string } | string | null;
          if (typeof parsedErr === 'string' && parsedErr.trim()) {
            lastErrorMsg = parsedErr.trim();
          } else if (parsedErr && typeof parsedErr === 'object') {
            lastErrorMsg = parsedErr.message || parsedErr.error || 'Kaggle Gradio API execution failed.';
          } else {
            lastErrorMsg = 'Kaggle Gradio returned an error (null payload).';
          }
        } catch {
          lastErrorMsg = rawData;
        }
      } else {
        lastErrorMsg = 'Kaggle Gradio returned an empty error payload.';
      }
    } else if (eventName === 'complete' || eventName === 'process_completed') {
      if (rawData && rawData !== 'null') {
        const parsed = JSON.parse(rawData) as unknown;
        if (Array.isArray(parsed)) {
          lastCompleteData = parsed;
        } else if (
          parsed &&
          typeof parsed === 'object' &&
          'output' in parsed &&
          typeof (parsed as { output?: { data?: unknown } }).output?.data !== 'undefined'
        ) {
          const nested = (parsed as { output: { data: unknown } }).output.data;
          if (Array.isArray(nested)) lastCompleteData = nested;
        }
      }
    }
  }

  if (lastCompleteData) return lastCompleteData;
  if (lastErrorMsg) throw new Error(lastErrorMsg);
  throw new Error('Gradio SSE stream closed without a completed image payload.');
}

function extractImageRefFromGradioOutput(outputs: unknown[]): {
  imageUrlOrData: string | null;
  metaMarkdown: string;
  resolvedSeed: string | null;
} {
  const galleryOrImage = outputs[0];
  let imageUrlOrData: string | null = null;
  let captionSeed: string | null = null;

  const pickFromCandidate = (candidate: unknown): { url: string | null; caption: string | null } => {
    if (!candidate) return { url: null, caption: null };
    if (typeof candidate === 'string') return { url: candidate, caption: null };
    if (typeof candidate === 'object') {
      const obj = candidate as Record<string, unknown>;
      const cap = typeof obj.caption === 'string' ? obj.caption : null;
      if (obj.image && typeof obj.image === 'object') {
        const inner = obj.image as Record<string, unknown>;
        if (typeof inner.url === 'string' && inner.url) return { url: inner.url, caption: cap };
        if (typeof inner.path === 'string' && inner.path) return { url: inner.path, caption: cap };
      }
      if (typeof obj.url === 'string' && obj.url) return { url: obj.url, caption: cap };
      if (typeof obj.path === 'string' && obj.path) return { url: obj.path, caption: cap };
    }
    return { url: null, caption: null };
  };

  if (Array.isArray(galleryOrImage) && galleryOrImage.length > 0) {
    const picked = pickFromCandidate(galleryOrImage[0]);
    imageUrlOrData = picked.url;
    captionSeed = picked.caption;
  } else {
    const picked = pickFromCandidate(galleryOrImage);
    imageUrlOrData = picked.url;
    captionSeed = picked.caption;
  }

  const metaMarkdown = typeof outputs[1] === 'string' ? outputs[1] : '';
  const seedMatch = /seed[:\s*`|-]*(\d{3,})/i.exec(`${metaMarkdown}\n${captionSeed || ''}`);
  return {
    imageUrlOrData,
    metaMarkdown,
    resolvedSeed: seedMatch ? seedMatch[1] : null,
  };
}

function rowToFluxRecord(row: Record<string, unknown>): FluxGeneratedImageRecord {
  const id = Number(row.id);
  return {
    id,
    imageKey: String(row.image_key || ''),
    prompt: String(row.prompt || ''),
    negativePrompt: String(row.negative_prompt || ''),
    width: Number(row.width || 1024),
    height: Number(row.height || 1024),
    steps: Number(row.steps || 16),
    cfg: Number(row.cfg ?? 1),
    sampler: String(row.sampler || 'euler'),
    scheduler: String(row.scheduler || 'simple'),
    denoise: Number(row.denoise ?? 1),
    seed: Number(row.seed ?? -1),
    resolvedSeed: row.resolved_seed ? String(row.resolved_seed) : null,
    stylePreset: String(row.style_preset || 'None (raw prompt)'),
    fileSizeBytes: Number(row.file_size_bytes || 0),
    durationMs: Number(row.duration_ms || 0),
    gradioEndpoint: String(row.gradio_endpoint || ''),
    metaMarkdown: String(row.meta_markdown || ''),
    imageUrl: `/api/v1/flux-test/images/${id}/png`,
    createdAt: String(row.created_at || ''),
  };
}

export async function listFluxGeneratedImages(db: AppDb, limit = 30): Promise<FluxGeneratedImageRecord[]> {
  await ensureFluxTable(db);
  const rows = await db.all<Record<string, unknown>>(
    `SELECT * FROM flux_generated_images ORDER BY id DESC LIMIT ?`,
    Math.max(1, Math.min(100, limit))
  );
  return rows.map(rowToFluxRecord);
}

export async function resolveFluxImageDiskPath(
  db: AppDb,
  id: number
): Promise<{ filePath: string; record: FluxGeneratedImageRecord } | null> {
  await ensureFluxTable(db);
  const row = await db.get<Record<string, unknown>>(`SELECT * FROM flux_generated_images WHERE id = ? LIMIT 1`, id);
  if (!row) return null;
  const stored = String(row.file_path || '');
  if (!stored) return null;

  const baseDir = path.resolve(config.fluxGeneratedDir);
  const candidate = path.isAbsolute(stored) ? path.resolve(stored) : path.resolve(process.cwd(), stored);
  if (!candidate.startsWith(baseDir + path.sep)) {
    return null;
  }
  if (!fs.existsSync(candidate)) return null;
  return { filePath: candidate, record: rowToFluxRecord(row) };
}

export async function deleteFluxGeneratedImage(db: AppDb, id: number): Promise<boolean> {
  await ensureFluxTable(db);
  const resolved = await resolveFluxImageDiskPath(db, id);
  const existing = await db.get<{ id: number }>(`SELECT id FROM flux_generated_images WHERE id = ? LIMIT 1`, id);
  if (!existing) return false;
  if (resolved && fs.existsSync(resolved.filePath)) {
    try {
      fs.unlinkSync(resolved.filePath);
    } catch {
      // ignore disk cleanup errors
    }
  }
  await db.run(`DELETE FROM flux_generated_images WHERE id = ?`, id);
  return true;
}

export async function generateFluxKleinPng(
  db: AppDb,
  req: FluxGenerateRequest,
  userId?: number
): Promise<FluxGeneratedImageRecord> {
  await ensureFluxTable(db);
  const startedAt = Date.now();

  const cfg = await getEffectiveFluxKleinConfig(db);
  const safeBaseUrl = await assertSafeOutboundUrl(cfg.url);
  const baseOrigin = safeBaseUrl.origin;

  const rawPrompt = req.prompt.trim();
  if (rawPrompt.length < 3) {
    throw new Error('Please enter a prompt of at least 3 characters.');
  }

  const stylePreset = req.stylePreset?.trim() || 'None (raw prompt)';
  const styleSuffix = STYLE_PROMPT_SUFFIXES[stylePreset];
  const effectivePrompt = styleSuffix ? `${rawPrompt}, ${styleSuffix}` : rawPrompt;

  const width = Math.max(256, Math.min(1536, Math.round((req.width ?? 1024) / 8) * 8));
  const height = Math.max(256, Math.min(1536, Math.round((req.height ?? 1024) / 8) * 8));
  const negPrompt = (req.negativePrompt || '').trim();
  const steps = Math.max(1, Math.min(50, Math.round(req.steps ?? 16)));
  const guidance = Math.max(0.5, Math.min(20, Number(req.cfg ?? 1)));
  const sampler = req.sampler || 'euler';
  const scheduler = req.scheduler || 'simple';
  const denoise = Math.max(0.05, Math.min(1, Number(req.denoise ?? 1)));
  const seed = Number.isFinite(req.seed) ? Math.round(req.seed!) : -1;

  const meta = await detectGradioMetadata(baseOrigin, cfg.apiKey, cfg.authHeaderMode, 12_000);
  if (meta.httpStatus && meta.httpStatus >= 500) {
    throw new Error(`Kaggle Gradio tunnel returned HTTP ${meta.httpStatus}. Make sure your Kaggle notebook is awake.`);
  }

  const postHeaders = buildGradioAuthHeaders(cfg.apiKey, cfg.authHeaderMode, {
    'Content-Type': 'application/json',
    accept: 'application/json',
  });

  const baseInputArgs: unknown[] = [
    effectivePrompt,
    width,
    height,
    1,
    negPrompt,
    steps,
    guidance,
    sampler,
    scheduler,
    denoise,
    seed,
  ];

  let outputs: unknown[] | null = null;

  if (meta.generateDep) {
    // Gradio 4/5 Queue protocol (/queue/join + /queue/data?session_hash=...) — supports gr.State() cleanly
    const depInputIds = meta.generateDep.inputs || [];
    const queueData = depInputIds.map((compId, idx) => {
      const comp = meta.componentsById.get(compId);
      if (comp?.type === 'state') {
        return Array.isArray(comp.props?.value) ? comp.props.value : [];
      }
      if (idx < baseInputArgs.length) {
        return baseInputArgs[idx];
      }
      return comp?.props?.value ?? null;
    });

    const sessionHash = `flux_${crypto.randomBytes(8).toString('hex')}`;
    const joinUrl = `${baseOrigin}${meta.apiPrefix}/queue/join`;
    const joinController = new AbortController();
    const joinTimer = setTimeout(() => joinController.abort(), 30_000);
    let eventId = '';
    try {
      const joinRes = await fetch(joinUrl, {
        method: 'POST',
        headers: postHeaders,
        body: JSON.stringify({
          data: queueData.length > 0 ? queueData : baseInputArgs,
          fn_index: meta.generateDep.id,
          trigger_id: meta.generateDep.targets?.[0]?.[0] ?? undefined,
          session_hash: sessionHash,
        }),
        redirect: 'error',
        signal: joinController.signal,
      });
      if (joinRes.status === 401 || joinRes.status === 403) {
        throw new Error('Kaggle Gradio API rejected credentials (Unauthorized). Verify your API key in API Configuration.');
      }
      if (!joinRes.ok) {
        const errText = await joinRes.text().catch(() => '');
        throw new Error(
          `Gradio queue join (${joinUrl}) returned HTTP ${joinRes.status}${errText ? `: ${errText.slice(0, 220)}` : ''}`
        );
      }
      const joinJson = (await joinRes.json().catch(() => null)) as { event_id?: string } | null;
      if (!joinJson?.event_id) {
        throw new Error('Kaggle Gradio queue did not return an event_id.');
      }
      eventId = joinJson.event_id;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Timed out submitting job to Kaggle Gradio queue.');
      }
      throw err;
    } finally {
      clearTimeout(joinTimer);
    }

    const queueSseUrl = `${baseOrigin}${meta.apiPrefix}/queue/data?session_hash=${encodeURIComponent(sessionHash)}`;
    const sseHeaders = buildGradioAuthHeaders(cfg.apiKey, cfg.authHeaderMode, {
      accept: 'text/event-stream',
    });
    const sseController = new AbortController();
    const sseTimer = setTimeout(() => sseController.abort(), 180_000);
    try {
      const sseRes = await fetch(queueSseUrl, { headers: sseHeaders, redirect: 'error', signal: sseController.signal });
      if (!sseRes.ok || !sseRes.body) {
        throw new Error(`Gradio queue stream failed with HTTP ${sseRes.status}.`);
      }

      const reader = sseRes.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let nlIdx: number;
        while ((nlIdx = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, nlIdx).trim();
          buffer = buffer.slice(nlIdx + 1);
          if (!line.startsWith('data:')) continue;
          const jsonText = line.slice(5).trim();
          if (!jsonText || jsonText === 'null') continue;

          let msg: {
            msg?: string;
            event_id?: string;
            success?: boolean;
            output?: { data?: unknown[]; error?: string | null };
          } | null = null;
          try {
            msg = JSON.parse(jsonText);
          } catch {
            continue;
          }
          if (!msg) continue;
          if (msg.event_id && msg.event_id !== eventId && msg.msg !== 'close_stream') continue;

          if (msg.msg === 'process_completed') {
            if (msg.success === false) {
              throw new Error(msg.output?.error || 'Kaggle GPU generation failed inside Gradio.');
            }
            if (Array.isArray(msg.output?.data)) {
              outputs = msg.output.data;
              break;
            }
          } else if (msg.msg === 'close_stream') {
            break;
          }
        }
        if (outputs) break;
      }

      try {
        await reader.cancel();
      } catch {
        // ignore cancel error
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Kaggle GPU image generation timed out after 180 seconds.');
      }
      throw err;
    } finally {
      clearTimeout(sseTimer);
    }

    if (!outputs) {
      throw new Error('Gradio queue stream closed before returning an image payload.');
    }
  } else {
    // Fallback to REST /call/generate_t2i for stateless Gradio endpoints
    const callEndpoint = `${baseOrigin}${meta.apiPrefix}/call/generate_t2i`;
    const enqueueController = new AbortController();
    const enqueueTimer = setTimeout(() => enqueueController.abort(), 30_000);
    let eventId = '';
    try {
      const enqueueRes = await fetch(callEndpoint, {
        method: 'POST',
        headers: postHeaders,
        body: JSON.stringify({ data: baseInputArgs }),
        redirect: 'error',
        signal: enqueueController.signal,
      });

      if (enqueueRes.status === 401 || enqueueRes.status === 403) {
        throw new Error('Kaggle Gradio API rejected credentials (Unauthorized). Verify your API key in API Configuration.');
      }
      if (!enqueueRes.ok) {
        const errText = await enqueueRes.text().catch(() => '');
        throw new Error(
          `Gradio API (${callEndpoint}) returned HTTP ${enqueueRes.status}${errText ? `: ${errText.slice(0, 220)}` : ''}`
        );
      }

      const enqueueJson = (await enqueueRes.json().catch(() => null)) as { event_id?: string } | null;
      if (!enqueueJson?.event_id) {
        throw new Error('Gradio API did not return an event_id for GPU execution.');
      }
      eventId = enqueueJson.event_id;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Timed out while submitting job to Kaggle Gradio API.');
      }
      throw err;
    } finally {
      clearTimeout(enqueueTimer);
    }

    const sseUrl = `${callEndpoint}/${encodeURIComponent(eventId)}`;
    const sseHeaders = buildGradioAuthHeaders(cfg.apiKey, cfg.authHeaderMode, {
      accept: 'text/event-stream',
    });

    const sseController = new AbortController();
    const sseTimer = setTimeout(() => sseController.abort(), 180_000);
    let rawSse = '';
    try {
      const sseRes = await fetch(sseUrl, { headers: sseHeaders, redirect: 'error', signal: sseController.signal });
      if (!sseRes.ok) {
        throw new Error(`Gradio result stream failed with HTTP ${sseRes.status}.`);
      }
      rawSse = await sseRes.text();
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Kaggle GPU image generation timed out after 180 seconds.');
      }
      throw err;
    } finally {
      clearTimeout(sseTimer);
    }

    outputs = parseGradioSseOutput(rawSse);
  }

  const { imageUrlOrData, metaMarkdown, resolvedSeed } = extractImageRefFromGradioOutput(outputs);
  if (!imageUrlOrData) {
    throw new Error('Kaggle Gradio completed generation but did not return an image.');
  }

  // 3. Download generated image securely (enforcing same-origin or data:image)
  let rawImageBuffer: Buffer;
  const dataUrlMatch = /^data:image\/(?:png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(imageUrlOrData.trim());
  if (dataUrlMatch) {
    rawImageBuffer = Buffer.from(dataUrlMatch[1].replace(/\s+/g, ''), 'base64');
  } else {
    const fileUrl = imageUrlOrData.startsWith('http://') || imageUrlOrData.startsWith('https://')
      ? new URL(imageUrlOrData)
      : new URL(
          imageUrlOrData.startsWith('/')
            ? `${baseOrigin}${imageUrlOrData}`
            : `${baseOrigin}${meta.apiPrefix}/file=${imageUrlOrData}`
        );

    if (fileUrl.origin !== baseOrigin) {
      throw new Error('Refusing off-origin file URL returned by remote Gradio server.');
    }
    await assertSafeOutboundUrl(fileUrl.toString());

    const imgController = new AbortController();
    const imgTimer = setTimeout(() => imgController.abort(), 30_000);
    try {
      const imgRes = await fetch(fileUrl.toString(), {
        headers: buildGradioAuthHeaders(cfg.apiKey, cfg.authHeaderMode),
        redirect: 'error',
        signal: imgController.signal,
      });
      if (!imgRes.ok) {
        throw new Error(`Failed downloading generated image from Gradio (HTTP ${imgRes.status}).`);
      }
      const arr = await imgRes.arrayBuffer();
      if (arr.byteLength > 25 * 1024 * 1024) {
        throw new Error('Generated image exceeds 25 MB safety cap.');
      }
      rawImageBuffer = Buffer.from(arr);
    } finally {
      clearTimeout(imgTimer);
    }
  }

  // 4. Normalize & validate into genuine PNG stored safely inside config.fluxGeneratedDir
  const pngBuffer = await sharp(rawImageBuffer).png({ compressionLevel: 6 }).toBuffer();
  const imgMeta = await sharp(pngBuffer).metadata();
  const actualWidth = imgMeta.width || width;
  const actualHeight = imgMeta.height || height;

  fs.mkdirSync(config.fluxGeneratedDir, { recursive: true });
  const imageKey = `flux3_klein_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const outAbs = path.resolve(config.fluxGeneratedDir, `${imageKey}.png`);
  const baseDirResolved = path.resolve(config.fluxGeneratedDir);
  if (!outAbs.startsWith(baseDirResolved + path.sep)) {
    throw new Error('Invalid destination file path.');
  }
  fs.writeFileSync(outAbs, pngBuffer);
  const relPath = path.relative(process.cwd(), outAbs).replace(/\\/g, '/');

  const durationMs = Date.now() - startedAt;
  const inserted = await db.get<{ id: number }>(
    `INSERT INTO flux_generated_images (
       image_key, prompt, negative_prompt, width, height, steps, cfg, sampler, scheduler,
       denoise, seed, resolved_seed, style_preset, file_path, file_size_bytes,
       duration_ms, gradio_endpoint, meta_markdown, created_by
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     RETURNING id`,
    imageKey,
    rawPrompt,
    negPrompt,
    actualWidth,
    actualHeight,
    steps,
    guidance,
    sampler,
    scheduler,
    denoise,
    seed,
    resolvedSeed,
    stylePreset,
    relPath,
    pngBuffer.length,
    durationMs,
    baseOrigin,
    metaMarkdown.slice(0, 2000),
    userId ?? null
  );

  const savedRow = await db.get<Record<string, unknown>>(
    `SELECT * FROM flux_generated_images WHERE id = ? LIMIT 1`,
    inserted!.id
  );
  return rowToFluxRecord(savedRow!);
}
