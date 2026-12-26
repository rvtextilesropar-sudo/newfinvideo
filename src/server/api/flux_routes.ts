import fs from 'fs';
import { Router } from 'express';
import { z } from 'zod';
import { getAppDb } from '../db/database';
import { type AuthedRequest, requireAdmin } from '../core/security';
import {
  deleteFluxGeneratedImage,
  generateFluxKleinPng,
  getEffectiveFluxKleinConfig,
  listFluxGeneratedImages,
  probeFluxKleinApi,
  resolveFluxImageDiskPath,
  saveFluxKleinConfig,
  toPublicFluxKleinConfig,
} from '../engines/flux_klein_client';
import { saveUploadedMbVisualAsset } from '../services/mb_visual_service';

export function createFluxTestRouter(): Router {
  const router = Router();

  router.get('/config', async (_req, res) => {
    try {
      const db = getAppDb();
      const cfg = await getEffectiveFluxKleinConfig(db);
      res.json({ config: toPublicFluxKleinConfig(cfg) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Could not load FLUX.3 Klein configuration.' });
    }
  });

  router.put('/config', requireAdmin, async (req: AuthedRequest, res) => {
    const schema = z.object({
      url: z.string().url().max(300),
      apiKey: z.string().max(400).optional(),
      clearApiKey: z.boolean().optional(),
      authHeaderMode: z.enum(['auto', 'bearer', 'x_api_key', 'none']).optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid API configuration payload.', details: parsed.error.flatten() });
      return;
    }

    try {
      const db = getAppDb();
      const updated = await saveFluxKleinConfig(db, parsed.data);
      res.json({ config: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not save FLUX.3 Klein configuration.' });
    }
  });

  router.post('/probe', async (req, res) => {
    const schema = z.object({
      url: z.string().url().max(300).optional(),
      apiKey: z.string().max(400).optional(),
      authHeaderMode: z.enum(['auto', 'bearer', 'x_api_key', 'none']).optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid probe parameters.' });
      return;
    }

    try {
      const db = getAppDb();
      const saved = await getEffectiveFluxKleinConfig(db);
      const targetUrl = parsed.data.url?.trim() || saved.url;
      const targetKey = parsed.data.apiKey?.trim() || saved.apiKey;
      const targetMode = parsed.data.authHeaderMode || saved.authHeaderMode;

      const probe = await probeFluxKleinApi(targetUrl, targetKey, targetMode);
      res.json({ probe });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Connection probe failed.' });
    }
  });

  router.get('/images', async (req, res) => {
    try {
      const db = getAppDb();
      const limitRaw = Number(req.query.limit ?? 30);
      const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(100, Math.floor(limitRaw)) : 30;
      const images = await listFluxGeneratedImages(db, limit);
      res.json({ images });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Could not list generated images.' });
    }
  });

  router.post('/generate', async (req: AuthedRequest, res) => {
    const schema = z.object({
      prompt: z.string().trim().min(3, 'Prompt must be at least 3 characters.').max(2000),
      negativePrompt: z.string().max(1000).optional(),
      width: z.number().int().min(256).max(1536).default(1024),
      height: z.number().int().min(256).max(1536).default(1024),
      steps: z.number().int().min(1).max(50).default(16),
      cfg: z.number().min(0.5).max(20).default(1),
      sampler: z.enum(['euler', 'dpmpp_2m', 'heun', 'ddim', 'uni_pc']).default('euler'),
      scheduler: z.enum(['simple', 'karras', 'exponential', 'sgm_uniform', 'normal', 'beta']).default('simple'),
      denoise: z.number().min(0.05).max(1).default(1),
      seed: z.number().int().min(-1).max(2147483647).default(-1),
      stylePreset: z.string().max(80).default('None (raw prompt)'),
    });

    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid generation parameters.', details: parsed.error.flatten() });
      return;
    }

    try {
      const db = getAppDb();
      const image = await generateFluxKleinPng(db, parsed.data, req.user?.id);
      res.status(201).json({ image });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Image generation failed on Kaggle GPU.';
      const statusCode = /Unauthorized|401|403/i.test(message) ? 502 : /timed out|reach|resolve|502|503/i.test(message) ? 502 : 400;
      res.status(statusCode).json({ error: message });
    }
  });

  router.get('/images/:id/png', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid image ID.' });
      return;
    }
    try {
      const db = getAppDb();
      const resolved = await resolveFluxImageDiskPath(db, id);
      if (!resolved) {
        res.status(404).json({ error: 'Generated PNG not found.' });
        return;
      }

      const wantDownload = req.query.download === '1' || req.query.download === 'true';
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader(
        'Content-Disposition',
        `${wantDownload ? 'attachment' : 'inline'}; filename="${resolved.record.imageKey}.png"`
      );
      fs.createReadStream(resolved.filePath).pipe(res);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed reading PNG file.' });
    }
  });

  router.post('/images/:id/add-to-vault', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid image ID.' });
      return;
    }
    const schema = z.object({
      title: z.string().min(2).max(120).optional(),
      epic: z.enum(['empires', 'crises', 'india']).default('empires'),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid Visual Vault payload.' });
      return;
    }

    try {
      const db = getAppDb();
      const resolved = await resolveFluxImageDiskPath(db, id);
      if (!resolved) {
        res.status(404).json({ error: 'Generated PNG not found.' });
        return;
      }
      const buf = fs.readFileSync(resolved.filePath);
      const dataUrl = `data:image/png;base64,${buf.toString('base64')}`;
      const asset = await saveUploadedMbVisualAsset(db, {
        title: parsed.data.title?.trim() || resolved.record.prompt.slice(0, 80),
        epic: parsed.data.epic,
        characters: [parsed.data.epic === 'india' ? 'indian_market' : 'wall_street'],
        moodTags: ['wallstreet_obsidian'],
        shotType: resolved.record.width >= resolved.record.height ? 'establishing_wide' : 'hero_portrait',
        dataUrl,
      });
      res.status(201).json({ asset });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not add PNG to Visual Vault.' });
    }
  });

  router.delete('/images/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid image ID.' });
      return;
    }
    try {
      const db = getAppDb();
      const deleted = await deleteFluxGeneratedImage(db, id);
      if (!deleted) {
        res.status(404).json({ error: 'Generated image not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Delete failed.' });
    }
  });

  return router;
}
