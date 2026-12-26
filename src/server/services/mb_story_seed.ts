import type { AppDb } from '../db/app_db';
import {
  MB_BRAND_DEFAULTS,
  type MBEpic,
  type MBHookMood,
  type MBMoodThemeId,
  type MBPillar,
  type MBSourceType,
} from '../../shared/mbRahasyaTypes';
import { MB_DESIGN_CATALOG, MB_HOOK_CATALOG } from '../../shared/mbDesignsCatalog';
import { listMbVisualAssets, seedMbBuiltinVisualAssets } from './mb_visual_service';
import { type CuratedStorySeed } from './seeds/fin_pack_helper';
import { FIN_PACK_1 } from './seeds/fin_pack_1';
import { FIN_PACK_2 } from './seeds/fin_pack_2';
import { FIN_PACK_3 } from './seeds/fin_pack_3';
import { FIN_PACK_4 } from './seeds/fin_pack_4';
import { FIN_PACK_5 } from './seeds/fin_pack_5';

export type { CuratedStorySeed };

export const SELECTED_FINANCIAL_STORY_KEYS = [
  'fin_billionaire_stories_ingvar_kamprad_ikea',
  'fin_money_psychology_loss_aversion_kahneman',
  'fin_scams_and_frauds_bernie_madoff_ponzi',
  'fin_generational_wealth_vanderbilt_fortune_vanished',
  'fin_india_finance_india_1991_gold_airlift',
] as const;

const RAW_FINANCIAL_STORIES: CuratedStorySeed[] = [
  ...FIN_PACK_1,
  ...FIN_PACK_2,
  ...FIN_PACK_3,
  ...FIN_PACK_4,
  ...FIN_PACK_5,
];

export const ALL_FINANCIAL_STORIES: CuratedStorySeed[] = SELECTED_FINANCIAL_STORY_KEYS
  .map((key) => RAW_FINANCIAL_STORIES.find((s) => s.storyKey === key))
  .filter((s): s is CuratedStorySeed => Boolean(s));

const OLD_EPICS = ['mahabharata', 'ramayana', 'connection'];
const OLD_STORY_KEY_PATTERNS = ['krishna', 'arjun', 'ram_', 'hanuman', 'karna', 'ravana', 'bhishma', 'draupadi', 'abhimanyu', 'shiva', 'sita', 'barbarika', 'ashwatthama', 'duryodhana', 'mb_'];

async function ensureFinancialDocumentaryBrand(db: AppDb): Promise<number | null> {
  const existing = await db.get<{ id: number }>(
    `SELECT id FROM brand_groups ORDER BY id ASC LIMIT 1`
  );
  if (existing) {
    await db.run(
      `UPDATE brand_groups
       SET group_key = 'arth_rahasya',
           name = ?,
           brand_wordmark = ?,
           handle_label = ?,
           website_label = ?,
           cta_tagline = ?,
           cta_subscribe_label = ?,
           cta_subscribe_sub = ?,
           hashtag_base = ?,
           language_scope = 'hi',
           is_enabled = TRUE,
           updated_at = NOW()
       WHERE id = ?`,
      MB_BRAND_DEFAULTS.name,
      MB_BRAND_DEFAULTS.wordmark,
      MB_BRAND_DEFAULTS.handle,
      MB_BRAND_DEFAULTS.website,
      MB_BRAND_DEFAULTS.tagline,
      MB_BRAND_DEFAULTS.ctaSubscribeLabel,
      MB_BRAND_DEFAULTS.ctaSubscribeSub,
      MB_BRAND_DEFAULTS.hashtags.join(' '),
      existing.id
    );
    return Number(existing.id);
  }
  const inserted = await db.get<{ id: number }>(
    `INSERT INTO brand_groups (
       group_key, name, brand_wordmark, handle_label, website_label, cta_tagline,
       cta_subscribe_label, cta_subscribe_sub, hashtag_base, language_scope, is_enabled
     ) VALUES ('arth_rahasya', ?, ?, ?, ?, ?, ?, ?, ?, 'hi', TRUE)
     ON CONFLICT (group_key) DO UPDATE SET
       name = EXCLUDED.name,
       brand_wordmark = EXCLUDED.brand_wordmark,
       handle_label = EXCLUDED.handle_label,
       website_label = EXCLUDED.website_label,
       cta_tagline = EXCLUDED.cta_tagline,
       updated_at = NOW()
     RETURNING id`,
    MB_BRAND_DEFAULTS.name,
    MB_BRAND_DEFAULTS.wordmark,
    MB_BRAND_DEFAULTS.handle,
    MB_BRAND_DEFAULTS.website,
    MB_BRAND_DEFAULTS.tagline,
    MB_BRAND_DEFAULTS.ctaSubscribeLabel,
    MB_BRAND_DEFAULTS.ctaSubscribeSub,
    MB_BRAND_DEFAULTS.hashtags.join(' ')
  );
  return inserted ? Number(inserted.id) : null;
}

async function purgeLegacyMythologyRows(db: AppDb): Promise<number> {
  let removed = 0;

  // Delete old mythology visual assets
  const resAssets = await db.run(
    `DELETE FROM mb_visual_assets WHERE asset_key LIKE 'mb_builtin_%' OR epic IN ('mahabharata', 'ramayana', 'connection')`
  );
  removed += Number((resAssets as { changes?: number } | undefined)?.changes || 0);

  // Delete old mythology scripts
  const resScripts = await db.run(
    `DELETE FROM mb_scripts WHERE epic IN ('mahabharata', 'ramayana', 'connection')`
  );
  removed += Number((resScripts as { changes?: number } | undefined)?.changes || 0);

  // Delete old mythology stories
  const resStories = await db.run(
    `DELETE FROM mb_stories
     WHERE epic IN ('mahabharata', 'ramayana', 'connection')
        OR story_key NOT LIKE 'fin_%'`
  );
  removed += Number((resStories as { changes?: number } | undefined)?.changes || 0);

  // Delete old designs, hooks, and carousels
  await db.run(`DELETE FROM brand_designs WHERE template_id LIKE 'mb_%' OR deity_key IN ('mahabharata', 'ramayana', 'connection', 'krishna', 'hanuman', 'ram', 'shiva')`);
  await db.run(`DELETE FROM phrases WHERE phrase_key LIKE 'MB_%' OR category LIKE 'mb_hook_%'`);
  await db.run(`DELETE FROM image_carousels WHERE deck_key LIKE 'mb_%' OR sign_or_number IN ('mahabharata', 'ramayana', 'connection')`);

  // Delete any stray custom stories that still contain old prefixes
  for (const pat of OLD_STORY_KEY_PATTERNS) {
    await db.run(`DELETE FROM mb_stories WHERE LOWER(story_key) LIKE ?`, `%${pat}%`);
  }
  for (const oldEpic of OLD_EPICS) {
    await db.run(`DELETE FROM mb_stories WHERE epic = ?`, oldEpic);
  }

  // Prune stories down to the exact 5 curated documentary stories
  const keepKeys = [...SELECTED_FINANCIAL_STORY_KEYS];
  const placeholders = keepKeys.map(() => '?').join(', ');
  const resPruned = await db.run(
    `DELETE FROM mb_stories WHERE story_key NOT IN (${placeholders})`,
    ...keepKeys
  );
  removed += Number((resPruned as { changes?: number } | undefined)?.changes || 0);

  return removed;
}

export async function seedMbRahasyaStories(db: AppDb): Promise<{ inserted: number; updated: number; total: number }> {
  await seedMbBuiltinVisualAssets(db);
  const assets = await listMbVisualAssets(db);
  const assetByKey = new Map(assets.map((a) => [a.assetKey, a]));

  let inserted = 0;
  let updated = 0;

  for (const s of ALL_FINANCIAL_STORIES) {
    const usedKeys = new Set<string>();
    const nonIndiaPool = assets.filter((a) => a.assetKey !== 'fin_builtin_mumbai_skyline');
    const resolvedScenes = (s.script.scenes || []).map((scene) => {
      const candidatePool = s.epic === 'india' ? assets : nonIndiaPool;
      let matched = scene.imageAssetKey ? assetByKey.get(scene.imageAssetKey) : undefined;
      if (
        !matched ||
        usedKeys.has(matched.assetKey) ||
        (s.epic !== 'india' && matched.assetKey === 'fin_builtin_mumbai_skyline')
      ) {
        matched =
          candidatePool.find((a) => !usedKeys.has(a.assetKey)) ||
          matched ||
          candidatePool[0] ||
          assets[0];
      }
      if (matched) usedKeys.add(matched.assetKey);
      return {
        ...scene,
        imageAssetKey: matched?.assetKey || scene.imageAssetKey || '',
        imageAssetId: matched?.id ?? scene.imageAssetId,
        imageTitle: matched?.title || scene.imageTitle,
      };
    });
    const scriptPayload = {
      ...s.script,
      scenes: resolvedScenes,
    };

    const existing = await db.get<{ id: number }>(
      `SELECT id FROM mb_stories WHERE story_key = ? LIMIT 1`,
      s.storyKey
    );

    if (existing) {
      await db.run(
        `UPDATE mb_stories
         SET epic = ?, pillar = ?, source_type = ?, source_ref = ?,
             title = ?, summary = ?, characters_json = ?::jsonb,
             default_hook_mood = ?, default_theme = ?, script_json = ?::jsonb,
             updated_at = NOW()
         WHERE id = ?`,
        s.epic as MBEpic,
        s.pillar as MBPillar,
        s.sourceType as MBSourceType,
        s.sourceRef,
        s.title,
        s.summary,
        JSON.stringify(s.characters),
        s.defaultHookMood as MBHookMood,
        s.defaultTheme as MBMoodThemeId,
        JSON.stringify(scriptPayload),
        existing.id
      );
      updated += 1;
    } else {
      await db.run(
        `INSERT INTO mb_stories (
           story_key, epic, pillar, source_type, source_ref, title, summary,
           characters_json, default_hook_mood, default_theme, script_json, status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?::jsonb, 'ready')
         ON CONFLICT (story_key) DO NOTHING`,
        s.storyKey,
        s.epic as MBEpic,
        s.pillar as MBPillar,
        s.sourceType as MBSourceType,
        s.sourceRef,
        s.title,
        s.summary,
        JSON.stringify(s.characters),
        s.defaultHookMood as MBHookMood,
        s.defaultTheme as MBMoodThemeId,
        JSON.stringify(scriptPayload)
      );
      inserted += 1;
    }
  }

  return { inserted, updated, total: ALL_FINANCIAL_STORIES.length };
}

export async function purgeAstrologyAndSeedMbRahasya(db: AppDb): Promise<{
  purgedRows: number;
  storiesTotal: number;
  designsSeeded: number;
  hooksSeeded: number;
}> {
  const brandId = await ensureFinancialDocumentaryBrand(db);
  const purgedRows = await purgeLegacyMythologyRows(db);
  await seedMbBuiltinVisualAssets(db);
  const storyResult = await seedMbRahasyaStories(db);

  // Seed 36 Financial Documentary Studio designs
  let designsSeeded = 0;
  for (const d of MB_DESIGN_CATALOG) {
    await db.run(
      `INSERT INTO brand_designs (
         design_key, template_id, display_name, deity_key, is_light_theme, is_active, brand_group_id
       ) VALUES (?, ?, ?, ?, ?, TRUE, ?)
       ON CONFLICT (design_key) DO UPDATE SET
         template_id = EXCLUDED.template_id,
         display_name = EXCLUDED.display_name,
         deity_key = EXCLUDED.deity_key,
         is_light_theme = EXCLUDED.is_light_theme,
         is_active = TRUE,
         updated_at = NOW()`,
      d.designKey,
      d.templateId,
      d.displayName,
      d.epic,
      Boolean(d.isLightTheme),
      brandId
    );
    designsSeeded += 1;
  }

  // Seed 50 Hindi/Hinglish financial documentary opening hooks
  let hooksSeeded = 0;
  for (const h of MB_HOOK_CATALOG) {
    const sentiment =
      h.mood === 'strange'
        ? 'cautious'
        : h.mood === 'question' || h.mood === 'twist'
          ? 'neutral'
          : 'positive';
    await db.run(
      `INSERT INTO phrases (
         phrase_key, language, category, sentiment, text, tags, cooldown_days, is_active, brand_group_id
       ) VALUES (?, 'hi', ?, ?, ?, ?::jsonb, 14, TRUE, ?)
       ON CONFLICT (phrase_key) DO UPDATE SET
         text = EXCLUDED.text,
         category = EXCLUDED.category,
         tags = EXCLUDED.tags,
         is_active = TRUE`,
      h.phraseKey,
      `fin_hook_${h.mood}`,
      sentiment,
      h.text,
      JSON.stringify([h.epic, h.mood, 'arth_rahasya', 'hindi', h.textHinglish || '']),
      brandId
    );
    hooksSeeded += 1;
  }

  // Update app_settings brand record to Financial Documentary Studio
  try {
    await db.run(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ('brand', ?::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      JSON.stringify({
        name: MB_BRAND_DEFAULTS.name,
        wordmark: MB_BRAND_DEFAULTS.wordmark,
        handle: MB_BRAND_DEFAULTS.handle,
        website: MB_BRAND_DEFAULTS.website,
        tagline: MB_BRAND_DEFAULTS.tagline,
        onlyBrand: 'arth_rahasya',
      })
    );
  } catch {
    // ignore if app_settings schema differs
  }

  return {
    purgedRows,
    storiesTotal: storyResult.total,
    designsSeeded,
    hooksSeeded,
  };
}

// Legacy migration exports kept as safe no-ops for src/server/db/database.ts compatibility
export async function migrateMbRahasyaToHindi(_db: AppDb): Promise<void> {}
export async function migrateMbRahasyaVisualUpgradeV2(_db: AppDb): Promise<void> {}
export async function migrateMbRahasyaSeoV3(_db: AppDb): Promise<void> {}
export async function migrateMbRahasyaSceneLinkageV4(_db: AppDb): Promise<void> {}
export async function migrateMbRahasyaSemanticLinkageV5(_db: AppDb): Promise<void> {}
export async function migrateMbRahasyaAccuracyV6(_db: AppDb): Promise<void> {}
export async function migrateMbRahasyaAutoQaV7(_db: AppDb): Promise<void> {}
