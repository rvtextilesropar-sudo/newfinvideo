import {
  MB_BRAND_DEFAULTS,
  buildMultiPlatformSeoPack,
  estimateScenesDurationSec,
  extractCharactersFromText,
  pickThemeForEpicAndMood,
  roundDurationBucket,
  type MBCameraMotion,
  type MBCropPreset,
  type MBEpic,
  type MBHookMood,
  type MBHookOption,
  type MBMoodThemeId,
  type MBPillar,
  type MBSceneBeat,
  type MBScriptBlueprint,
  type MBShotType,
  type MBSourceType,
  type MBTransition,
  type MBVoiceId,
} from './mbRahasyaTypes';

export type ImportFormat = 'json' | 'csv';
export type DetectedImportLayout =
  | 'json_single'
  | 'json_batch'
  | 'json_hooks'
  | 'csv_unified'
  | 'csv_scenes'
  | 'csv_hooks';

export interface ImportedHookItem {
  mood: MBHookMood;
  label: string;
  epic: MBEpic;
  spokenDevanagari: string;
  spokenHinglish: string;
  onScreenText: string;
  onScreenTextHinglish: string;
  highlightWords: string[];
  scriptTitle?: string;
}

export interface ParsedImportedScript {
  scriptKey: string;
  title: string;
  titleHinglish: string;
  summary: string;
  epic: MBEpic;
  pillar: MBPillar;
  language: 'hi' | 'hinglish';
  voiceProvider: MBVoiceId;
  aspectRatio: '16:9' | '9:16';
  wordCount: number;
  estimatedMinutes: number;
  sceneCount: number;
  hookCount: number;
  blueprint: MBScriptBlueprint;
}

export interface DocumentaryImportPreview {
  detectedFormat: ImportFormat;
  detectedLayout: DetectedImportLayout;
  scripts: ParsedImportedScript[];
  standaloneHooks: ImportedHookItem[];
  totalWords: number;
  totalEstimatedMinutes: number;
  warnings: string[];
}

export interface DocumentaryImportOptions {
  formatHint?: 'auto' | ImportFormat;
  fallbackTitle?: string;
  fallbackEpic?: MBEpic;
  fallbackPillar?: MBPillar;
  fallbackTheme?: MBMoodThemeId;
  fallbackVoice?: MBVoiceId;
  fallbackLanguage?: 'hi' | 'hinglish';
  fallbackAspectRatio?: '16:9' | '9:16';
}

const VALID_EPICS: MBEpic[] = ['empires', 'crises', 'india'];
const VALID_PILLARS: MBPillar[] = [
  'billionaire_stories',
  'corporate_empires',
  'wealth_and_power',
  'money_psychology',
  'middle_class_money',
  'startups_entrepreneurs',
  'scams_and_frauds',
  'market_crashes',
  'banking_and_currency',
  'generational_wealth',
  'corporate_wars',
  'rags_to_riches',
  'india_finance',
  'financial_history',
  'hidden_money_truths',
];
const VALID_MOODS: MBHookMood[] = ['emotional', 'enthusiastic', 'strange', 'question', 'twist', 'connection'];
const VALID_ROLES: MBSceneBeat['role'][] = ['hook', 'setup', 'mystery', 'twist', 'reveal', 'cta'];
const VALID_THEMES: MBMoodThemeId[] = [
  'wallstreet_obsidian',
  'bullion_amber',
  'crisis_crimson',
  'reserve_emerald',
  'dalal_indigo',
  'archive_slate',
];
const VALID_SHOT_TYPES: MBShotType[] = [
  'establishing_wide',
  'hero_portrait',
  'dramatic_closeup',
  'duo_confrontation',
  'action_midshot',
  'divine_reveal',
  'artifact_detail',
];
const VALID_MOTIONS: MBCameraMotion[] = [
  'zoom_in_punch',
  'slow_push',
  'pull_out_reveal',
  'pan_left',
  'pan_right',
  'drift_up',
];
const VALID_TRANSITIONS: MBTransition[] = ['fade', 'fadeblack', 'dissolve', 'wipeleft', 'smoothleft'];
const VALID_CROPS: MBCropPreset[] = [
  'full',
  'closeup_top',
  'closeup_center',
  'closeup_left',
  'closeup_right',
  'detail_zoom',
  'pan_frame_left',
  'pan_frame_right',
];
const VALID_SOURCE_TYPES: MBSourceType[] = [
  'public_filing',
  'historical_archive',
  'central_bank_record',
  'investigative_report',
];
const VALID_VOICES: MBVoiceId[] = [
  'edge_neural_madhur',
  'edge_neural_swara',
  'gemini_narration_charon',
  'gemini_narration_orus',
  'gemini_narration_fenrir',
  'gemini_narration_kore',
  'gemini_narration_aoede',
  'gemini_narration_lite',
  'maya2_tts',
  'google_tts',
  'mithi_v2_flash',
];

const DEVANAGARI_RE = /[\u0900-\u097F]/;

function countWords(text: string): number {
  const cleaned = String(text || '')
    .replace(/[।!?,.;:()[\]{}"'“”‘’—–-]+/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

function normKey(key: string): string {
  return key
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

function pickStr(obj: Record<string, unknown>, keys: string[], fallback = ''): string {
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === 'string' && val.trim()) return val.trim();
    if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  }
  return fallback;
}

function pickList(obj: Record<string, unknown>, keys: string[]): string[] {
  for (const k of keys) {
    const val = obj[k];
    if (Array.isArray(val)) {
      return val.map((x) => String(x || '').trim()).filter(Boolean);
    }
    if (typeof val === 'string' && val.trim()) {
      return val
        .split(/[|;,]/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function pickPipeList(obj: Record<string, unknown>, keys: string[]): string[] {
  for (const k of keys) {
    const val = obj[k];
    if (Array.isArray(val)) {
      return val.map((x) => String(x || '').trim()).filter(Boolean);
    }
    if (typeof val === 'string' && val.trim()) {
      return val
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function normalizeEpic(raw: string, fallback: MBEpic = 'empires'): MBEpic {
  const v = raw.trim().toLowerCase();
  if ((VALID_EPICS as string[]).includes(v)) return v as MBEpic;
  if (v.includes('india') || v.includes('bharat') || v.includes('middle')) return 'india';
  if (v.includes('cris') || v.includes('scam') || v.includes('crash') || v.includes('fraud') || v.includes('bank')) {
    return 'crises';
  }
  return fallback;
}

function normalizePillar(raw: string, fallback: MBPillar = 'billionaire_stories'): MBPillar {
  const v = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if ((VALID_PILLARS as string[]).includes(v)) return v as MBPillar;
  if (v.includes('scam') || v.includes('fraud')) return 'scams_and_frauds';
  if (v.includes('crash') || v.includes('crisis')) return 'market_crashes';
  if (v.includes('psych')) return 'money_psychology';
  if (v.includes('middle')) return 'middle_class_money';
  if (v.includes('india')) return 'india_finance';
  if (v.includes('bank') || v.includes('currency') || v.includes('rbi') || v.includes('fed')) return 'banking_and_currency';
  if (v.includes('generat') || v.includes('family')) return 'generational_wealth';
  if (v.includes('startup') || v.includes('entrep')) return 'startups_entrepreneurs';
  if (v.includes('war') || v.includes('rival')) return 'corporate_wars';
  if (v.includes('empire') || v.includes('corp')) return 'corporate_empires';
  if (v.includes('history')) return 'financial_history';
  if (v.includes('rags')) return 'rags_to_riches';
  if (v.includes('truth')) return 'hidden_money_truths';
  if (v.includes('wealth') || v.includes('power')) return 'wealth_and_power';
  return fallback;
}

function normalizeMood(raw: string, fallback: MBHookMood = 'question'): MBHookMood {
  const v = raw.trim().toLowerCase();
  return (VALID_MOODS as string[]).includes(v) ? (v as MBHookMood) : fallback;
}

function normalizeTheme(raw: string, epic: MBEpic, mood: MBHookMood, fallback?: MBMoodThemeId): MBMoodThemeId {
  const v = raw.trim().toLowerCase();
  if ((VALID_THEMES as string[]).includes(v)) return v as MBMoodThemeId;
  return fallback || pickThemeForEpicAndMood(epic, mood);
}

function normalizeVoice(raw: string, fallback: MBVoiceId = 'edge_neural_madhur'): MBVoiceId {
  const v = raw.trim().toLowerCase();
  if ((VALID_VOICES as string[]).includes(v)) return v as MBVoiceId;
  return fallback;
}

function normalizeSourceType(raw: string): MBSourceType {
  const v = raw.trim().toLowerCase();
  if ((VALID_SOURCE_TYPES as string[]).includes(v)) return v as MBSourceType;
  if (v.includes('central') || v.includes('bank') || v.includes('rbi') || v.includes('fed')) return 'central_bank_record';
  if (v.includes('filing') || v.includes('sec') || v.includes('annual')) return 'public_filing';
  if (v.includes('investig') || v.includes('report')) return 'investigative_report';
  return 'historical_archive';
}

function formatTimestampRange(startSec: number, endSec: number): string {
  const fmt = (total: number) => {
    const s = Math.max(0, Math.round(total));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  };
  return `${fmt(startSec)}–${fmt(endSec)}`;
}

function makeShortCaption(text: string, maxWords = 8): string {
  return String(text || '')
    .replace(/[।!?—–,:;]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, maxWords)
    .join(' ');
}

function extractAutoHighlights(text: string): string[] {
  const nums = text.match(/[\d,.$₹%]+/g) || [];
  const words = text
    .replace(/[।!?—–,:;()[\]"'“”‘’]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 5);
  return Array.from(new Set([...nums.slice(0, 2), ...words.slice(0, 2)])).slice(0, 3);
}

/** RFC-4180 CSV parser with UTF-8 BOM stripping and multiline quoted cell support */
export function parseCsvRecords(rawCsv: string): { headers: string[]; rows: Array<Record<string, string>> } {
  const text = rawCsv.replace(/^\uFEFF/, '');
  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) matrix.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      if (row.some((c) => c.trim() !== '')) matrix.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) matrix.push(row);

  if (matrix.length < 2) {
    return { headers: (matrix[0] || []).map(normKey).filter(Boolean), rows: [] };
  }

  const headers = matrix[0].map(normKey);
  const rows: Array<Record<string, string>> = [];
  for (let r = 1; r < matrix.length; r++) {
    const vals = matrix[r];
    if (!vals.some((v) => v.trim() !== '')) continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      const h = headers[c];
      if (!h) continue;
      obj[h] = (vals[c] ?? '').trim();
    }
    rows.push(obj);
  }
  return { headers, rows };
}

function escapeCsvCell(val: unknown): string {
  let s = String(val ?? '');
  // Guard against spreadsheet formula execution when opened in Excel/Sheets
  if (/^[=@\t\r]/.test(s) || /^[+-][a-zA-Z(]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function serializeCsvRecords(headers: string[], rows: Array<Record<string, unknown>>): string {
  const lines: string[] = [headers.map(escapeCsvCell).join(',')];
  for (const r of rows) {
    lines.push(headers.map((h) => escapeCsvCell(r[h])).join(','));
  }
  // Include UTF-8 BOM so Devanagari Hindi renders cleanly in Microsoft Excel
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

function normalizeSceneRecord(
  rawInput: Record<string, unknown>,
  idx: number,
  defaults: { epic: MBEpic; themeId: MBMoodThemeId; subjects: string[]; language: 'hi' | 'hinglish' }
): MBSceneBeat {
  const obj: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawInput)) {
    obj[normKey(k)] = v;
  }

  const narrationHi = pickStr(obj, [
    'narrationdevanagari',
    'narration_devanagari',
    'narration_hi',
    'hindi_narration',
    'narrationline',
    'narration_line',
    'narration',
    'script_hi',
    'spoken_hi',
    'text',
  ]);
  const narrationHg = pickStr(obj, [
    'narrationhinglish',
    'narration_hinglish',
    'narration_hg',
    'hinglish_narration',
    'script_hg',
    'spoken_hg',
  ]);

  const primaryNarration =
    defaults.language === 'hinglish'
      ? narrationHg || narrationHi
      : narrationHi || narrationHg;

  const captionHi =
    pickStr(obj, ['onscreencaption', 'on_screen_caption', 'caption_hi', 'caption', 'subtitle']) ||
    makeShortCaption(narrationHi || primaryNarration, 8);
  const captionHg =
    pickStr(obj, ['onscreencaptionhinglish', 'on_screen_caption_hinglish', 'caption_hg']) ||
    makeShortCaption(narrationHg || primaryNarration, 8);

  const highlights = pickList(obj, ['captionhighlightwords', 'caption_highlight_words', 'highlights', 'highlight_words']);
  const roleRaw = pickStr(obj, ['role', 'act_role', 'beat_role'], idx === 0 ? 'hook' : 'setup').toLowerCase();
  const role = (VALID_ROLES as string[]).includes(roleRaw) ? (roleRaw as MBSceneBeat['role']) : idx === 0 ? 'hook' : 'setup';

  const explicitDur = Number(pickStr(obj, ['durationsec', 'duration_sec', 'duration', 'seconds']));
  const estSpeechSec = Math.max(8, Math.round(countWords(primaryNarration) / 2.25) + 1);
  const durationSec = Number.isFinite(explicitDur) && explicitDur >= 3 ? Math.round(explicitDur) : estSpeechSec;

  const shotRaw = pickStr(obj, ['shottype', 'shot_type']).toLowerCase();
  const motionRaw = pickStr(obj, ['cameramotion', 'camera_motion']).toLowerCase();
  const transRaw = pickStr(obj, ['transition']).toLowerCase();
  const cropRaw = pickStr(obj, ['croppreset', 'crop_preset']).toLowerCase();

  const chars = pickList(obj, ['characters', 'subjects', 'domain_tags']);
  const effectiveChars = chars.length > 0 ? chars : defaults.subjects;

  return {
    sceneIndex: Number(pickStr(obj, ['sceneindex', 'scene_index', 'scene_number', 'index'])) || idx + 1,
    label: pickStr(obj, ['label', 'act_label', 'scene_label', 'heading'], `Scene ${idx + 1}`),
    role,
    hookShift: Boolean(obj.hookshift ?? obj.hook_shift ?? (role === 'twist' || idx === 1)),
    durationSec,
    timestampRange: pickStr(obj, ['timestamprange', 'timestamp_range', 'timestamp']),
    narrationLine: primaryNarration,
    narrationDevanagari: narrationHi || primaryNarration,
    narrationHinglish: narrationHg || undefined,
    onScreenCaption: defaults.language === 'hinglish' ? captionHg || captionHi : captionHi || captionHg,
    onScreenCaptionHinglish: captionHg || undefined,
    captionHighlightWords: highlights.length > 0 ? highlights.slice(0, 3) : extractAutoHighlights(primaryNarration),
    visualCue: pickStr(obj, ['visualcue', 'visual_cue', 'broll', 'visual'], `Editorial documentary visual for scene ${idx + 1}`),
    characters: effectiveChars.length > 0 ? effectiveChars : ['wall_street'],
    shotType: (VALID_SHOT_TYPES as string[]).includes(shotRaw)
      ? (shotRaw as MBShotType)
      : VALID_SHOT_TYPES[idx % VALID_SHOT_TYPES.length],
    cameraMotion: (VALID_MOTIONS as string[]).includes(motionRaw)
      ? (motionRaw as MBCameraMotion)
      : VALID_MOTIONS[idx % VALID_MOTIONS.length],
    transition: (VALID_TRANSITIONS as string[]).includes(transRaw) ? (transRaw as MBTransition) : 'fade',
    moodTheme: (VALID_THEMES as string[]).includes(pickStr(obj, ['moodtheme', 'mood_theme', 'theme']))
      ? (pickStr(obj, ['moodtheme', 'mood_theme', 'theme']) as MBMoodThemeId)
      : defaults.themeId,
    cropPreset: (VALID_CROPS as string[]).includes(cropRaw)
      ? (cropRaw as MBCropPreset)
      : VALID_CROPS[idx % VALID_CROPS.length],
    imageAssetKey: pickStr(obj, ['imageassetkey', 'image_asset_key', 'image_a', 'imagea', 'shot_a', 'image_1', 'image1']),
    secondaryImageAssetKey:
      pickStr(obj, [
        'secondaryimageassetkey',
        'secondary_image_asset_key',
        'image_b',
        'imageb',
        'shot_b',
        'image_2',
        'image2',
        'secondary_image',
      ]) || undefined,
    secondaryCropPreset: (VALID_CROPS as string[]).includes(
      pickStr(obj, ['secondarycroppreset', 'secondary_crop_preset', 'crop_b']).toLowerCase()
    )
      ? (pickStr(obj, ['secondarycroppreset', 'secondary_crop_preset', 'crop_b']).toLowerCase() as MBCropPreset)
      : undefined,
    imagePrompt: pickStr(obj, ['imageprompt', 'image_prompt', 'visualcue', 'visual_cue']),
  };
}

function normalizeHookRecord(rawInput: Record<string, unknown>, idx: number, epicFallback: MBEpic = 'empires'): ImportedHookItem {
  const obj: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawInput)) {
    obj[normKey(k)] = v;
  }
  const mood = normalizeMood(pickStr(obj, ['mood', 'hook_mood', 'angle']), 'question');
  const spokenHi = pickStr(obj, ['spokendevanagari', 'spoken_devanagari', 'spoken_hi', 'spokenline', 'spoken_line', 'narration_hi', 'text', 'hook_text']);
  const spokenHg = pickStr(obj, ['spokenhinglish', 'spoken_hinglish', 'spoken_hg', 'narration_hg', 'text_hinglish', 'texthinglish']);
  const onScreenHi = pickStr(obj, ['onscreentext', 'on_screen_text', 'caption_hi', 'on_screen_caption']) || makeShortCaption(spokenHi || spokenHg, 7);
  const onScreenHg = pickStr(obj, ['onscreentexthinglish', 'on_screen_text_hinglish', 'caption_hg']) || makeShortCaption(spokenHg || spokenHi, 7);
  const highlights = pickList(obj, ['highlightwords', 'highlight_words', 'highlights']);

  return {
    mood,
    label: pickStr(obj, ['label', 'hook_label', 'title'], `Hook ${idx + 1}`),
    epic: normalizeEpic(pickStr(obj, ['epic', 'series']), epicFallback),
    spokenDevanagari: spokenHi || spokenHg,
    spokenHinglish: spokenHg || spokenHi,
    onScreenText: onScreenHi,
    onScreenTextHinglish: onScreenHg,
    highlightWords: highlights.length > 0 ? highlights.slice(0, 3) : extractAutoHighlights(spokenHi || spokenHg),
    scriptTitle: pickStr(obj, ['script_title', 'story_title']) || undefined,
  };
}

function finalizeBlueprint(
  metaRaw: Record<string, unknown>,
  rawScenes: Record<string, unknown>[],
  rawHooks: Record<string, unknown>[],
  opts: DocumentaryImportOptions,
  idx: number,
  warnings: string[]
): ParsedImportedScript {
  const meta: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(metaRaw)) {
    meta[normKey(k)] = v;
  }

  const fallbackTitle = (opts.fallbackTitle || '').trim() || `Imported Financial Documentary ${idx + 1}`;
  const titleHi = pickStr(meta, ['title', 'title_hi', 'titledevanagari'], fallbackTitle);
  const titleHg = pickStr(meta, ['titlehinglish', 'title_hinglish', 'title_hg'], titleHi);
  const summary = pickStr(meta, ['summary', 'description', 'overview'], `${titleHi} — imported financial documentary script.`);
  const epic = normalizeEpic(pickStr(meta, ['epic', 'series']), opts.fallbackEpic || 'empires');
  const pillar = normalizePillar(pickStr(meta, ['pillar', 'category']), opts.fallbackPillar || 'billionaire_stories');
  const hookMood = normalizeMood(pickStr(meta, ['hookmood', 'hook_mood']), 'question');
  const themeId = normalizeTheme(pickStr(meta, ['themeid', 'theme_id', 'theme']), epic, hookMood, opts.fallbackTheme);
  const voiceProvider = normalizeVoice(pickStr(meta, ['voiceprovider', 'voice_provider', 'voice']), opts.fallbackVoice || 'edge_neural_madhur');
  const aspectRatioRaw = pickStr(meta, ['aspectratio', 'aspect_ratio', 'format']);
  const aspectRatio: '16:9' | '9:16' = aspectRatioRaw === '9:16' ? '9:16' : opts.fallbackAspectRatio || '16:9';
  const langRaw = pickStr(meta, ['language', 'lang']).toLowerCase();

  const rawTextSample = rawScenes
    .slice(0, 3)
    .map((s) => `${s.narrationDevanagari || s.narration_hi || s.narration || ''}`)
    .join(' ');
  const detectedDevanagari = DEVANAGARI_RE.test(titleHi) || DEVANAGARI_RE.test(rawTextSample);
  const language: 'hi' | 'hinglish' =
    langRaw === 'hinglish' || langRaw === 'hg'
      ? 'hinglish'
      : langRaw === 'hi' || langRaw === 'hindi'
        ? 'hi'
        : opts.fallbackLanguage || (detectedDevanagari ? 'hi' : 'hinglish');

  const sourceType = normalizeSourceType(pickStr(meta, ['sourcetype', 'source_type']));
  const sourceRef = pickStr(meta, ['sourceref', 'source_ref', 'source'], 'Imported Research Archive');
  const yearTag = pickStr(meta, ['yeartag', 'year_tag', 'year'], '');
  const subjects = Array.from(
    new Set([
      ...pickList(meta, ['characters', 'subjects', 'domain_tags']),
      ...extractCharactersFromText(`${titleHi} ${titleHg} ${summary}`),
    ])
  );
  const effectiveSubjects = subjects.length > 0 ? subjects : ['wall_street', 'archive_history'];

  const hooksNormalized = rawHooks.map((h, hi) => normalizeHookRecord(h, hi, epic));
  const hooks: MBHookOption[] =
    hooksNormalized.length > 0
      ? hooksNormalized.map((h, i) => ({
          index: i,
          mood: h.mood,
          label: h.label,
          spokenLine: language === 'hinglish' ? h.spokenHinglish || h.spokenDevanagari : h.spokenDevanagari || h.spokenHinglish,
          spokenDevanagari: h.spokenDevanagari,
          spokenHinglish: h.spokenHinglish,
          onScreenText: language === 'hinglish' ? h.onScreenTextHinglish || h.onScreenText : h.onScreenText,
          onScreenTextHinglish: h.onScreenTextHinglish,
          highlightWords: h.highlightWords,
        }))
      : [
          {
            index: 0,
            mood: hookMood,
            label: 'Opening Hook',
            spokenLine: titleHi,
            spokenDevanagari: titleHi,
            spokenHinglish: titleHg,
            onScreenText: makeShortCaption(titleHi, 7),
            onScreenTextHinglish: makeShortCaption(titleHg, 7),
            highlightWords: extractAutoHighlights(titleHi),
          },
        ];

  const scenesRawList = rawScenes.filter((s) => Object.values(s).some((v) => String(v ?? '').trim() !== ''));
  const normalizedScenes = scenesRawList.map((s, si) =>
    normalizeSceneRecord(s, si, {
      epic,
      themeId,
      subjects: effectiveSubjects,
      language,
    })
  );

  // Fill sequential timestamp ranges if any are missing
  let cursorSec = 0;
  const scenes: MBSceneBeat[] = normalizedScenes.map((sc, idx) => {
    const start = cursorSec;
    const end = cursorSec + Math.max(4, Math.round(sc.durationSec || 15));
    cursorSec = end;
    return {
      ...sc,
      sceneIndex: idx + 1,
      timestampRange: sc.timestampRange || formatTimestampRange(start, end),
    };
  });

  if (scenes.length === 0) {
    warnings.push(`"${titleHi}": no narration scenes were found.`);
  }

  const wordCount = scenes.reduce(
    (sum, s) => sum + countWords(language === 'hinglish' ? s.narrationHinglish || s.narrationLine : s.narrationDevanagari || s.narrationLine),
    0
  );
  const estSecFromSpeech = estimateScenesDurationSec(scenes);
  const explicitTargetMin = Number(pickStr(meta, ['targetminutes', 'target_minutes']));
  const estMinutes = Math.max(0.2, Math.round((estSecFromSpeech / 60) * 10) / 10);
  const targetMinutes =
    Number.isFinite(explicitTargetMin) && explicitTargetMin >= 1
      ? Math.round(explicitTargetMin)
      : Math.max(1, Math.round(estMinutes));

  if (estMinutes < 6.5 && scenes.length > 0) {
    warnings.push(
      `"${titleHi}": currently ~${estMinutes} min (${wordCount} words). For a 7–12 min video, target ~950–1,650 spoken words across 18–36 scenes.`
    );
  }

  const conceptHi = pickStr(meta, ['conceptbreakdownhi', 'concept_breakdown_hi', 'concept_hi']);
  const conceptHg = pickStr(meta, ['conceptbreakdownhinglish', 'concept_breakdown_hinglish', 'concept_hg']);
  const realFacts = pickPipeList(meta, ['realfacts', 'real_facts', 'facts']);
  const hashtags = pickList(meta, ['hashtags']);
  const youtubeTags = pickList(meta, ['youtubetags', 'youtube_tags', 'tags']);
  const ctaHi = pickStr(
    meta,
    ['ctaloopLine', 'cta_loopline', 'cta_hi', 'cta'],
    'ऐसे ही तथ्यात्मक आर्थिक और बिज़नेस डॉक्यूमेंट्री के लिए Financial Documentary Studio को सब्सक्राइब करें।'
  );
  const ctaHg = pickStr(
    meta,
    ['ctaloopLinehinglish', 'cta_loopline_hinglish', 'cta_hg'],
    'Aise hi factual financial aur business documentaries ke liye Financial Documentary Studio ko subscribe karein.'
  );

  const thumbMeta =
    meta.thumbnailconcept && typeof meta.thumbnailconcept === 'object'
      ? (meta.thumbnailconcept as Record<string, unknown>)
      : meta;
  const thumbHeadHi = pickStr(
    thumbMeta,
    ['headlinehi', 'headline_hi', 'thumbnail_headline_hi', 'thumb_hi'],
    makeShortCaption(titleHi, 7)
  );
  const thumbHeadHg = pickStr(
    thumbMeta,
    ['headlinehinglish', 'headline_hinglish', 'thumbnail_headline_hg', 'thumb_hg'],
    makeShortCaption(titleHg, 7)
  );
  const thumbVisual = pickStr(
    thumbMeta,
    ['visualscene', 'visual_scene', 'thumbnail_visual', 'thumb_visual'],
    `Editorial archival documentary composition illustrating ${titleHg}`
  );
  const thumbColor = pickStr(
    thumbMeta,
    ['colorscheme', 'color_scheme', 'thumbnail_colors'],
    'Obsidian slate background, warm bullion gold accent, crisp typography'
  );

  const seo = buildMultiPlatformSeoPack({
    title: titleHi,
    summary,
    epic,
    pillar,
    sourceType,
    sourceRef,
    characters: effectiveSubjects,
    hookLine: hooks[0]?.spokenLine,
    ctaLoopLine: ctaHi,
    hashtags: hashtags.length > 0 ? hashtags : [...MB_BRAND_DEFAULTS.hashtags],
  });

  const blueprint: MBScriptBlueprint = {
    title: titleHi,
    titleHinglish: titleHg,
    epic,
    pillar,
    sourceType,
    sourceRef,
    language,
    artStyle: 'cinematic_documentary',
    durationSec: roundDurationBucket(estSecFromSpeech || targetMinutes * 60),
    targetMinutes,
    yearTag,
    aspectRatio,
    hookMood,
    selectedHookIndex: 0,
    themeId,
    characters: effectiveSubjects,
    hooks,
    ctaLoopLine: ctaHi,
    ctaLoopLineHinglish: ctaHg,
    conceptBreakdownHi: conceptHi || undefined,
    conceptBreakdownHinglish: conceptHg || undefined,
    realFacts: realFacts.length > 0 ? realFacts : undefined,
    thumbnailConcept: {
      visualScene: thumbVisual,
      headlineHi: thumbHeadHi,
      headlineHinglish: thumbHeadHg,
      emotionCue: hookMood,
      colorScheme: thumbColor,
    },
    seoTitle: pickStr(meta, ['seotitle', 'seo_title'], seo.seoTitle),
    seoTitleHinglish: pickStr(meta, ['seotitlehinglish', 'seo_title_hinglish'], `${titleHg} | Financial Documentary Studio`),
    seoDescription: pickStr(meta, ['seodescription', 'seo_description'], seo.seoDescription),
    seoDescriptionHinglish: pickStr(meta, ['seodescriptionhinglish', 'seo_description_hinglish'], `${summary}\n\nSource: ${sourceRef}\n\n${ctaHg}`),
    hashtags: hashtags.length > 0 ? hashtags : seo.hashtags,
    youtubeTags: youtubeTags.length > 0 ? youtubeTags : seo.youtubeTags,
    socialSeo: seo.socialSeo,
    scenes,
    generator: 'curated_vault',
  };

  return {
    scriptKey: pickStr(meta, ['scriptkey', 'script_key', 'storykey', 'story_key'], `imported_${idx + 1}`),
    title: titleHi,
    titleHinglish: titleHg,
    summary,
    epic,
    pillar,
    language,
    voiceProvider,
    aspectRatio,
    wordCount,
    estimatedMinutes: estMinutes,
    sceneCount: scenes.length,
    hookCount: hooks.length,
    blueprint,
  };
}

/**
 * Parses and validates JSON or CSV containing documentary scripts, scenes, and/or hooks.
 */
export function parseDocumentaryImportInput(
  rawText: string,
  options: DocumentaryImportOptions = {}
): DocumentaryImportPreview {
  const trimmed = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    throw new Error('Uploaded file or pasted content is empty.');
  }
  if (trimmed.length > 25 * 1024 * 1024) {
    throw new Error('Import payload exceeds the 25 MB limit.');
  }

  const warnings: string[] = [];
  const formatHint = options.formatHint || 'auto';
  const looksLikeJson = formatHint === 'json' || (formatHint === 'auto' && (trimmed.startsWith('{') || trimmed.startsWith('[')));

  if (looksLikeJson) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      throw new Error(`Invalid JSON syntax: ${err instanceof Error ? err.message : 'Unable to parse JSON'}`);
    }

    const scripts: ParsedImportedScript[] = [];
    const standaloneHooks: ImportedHookItem[] = [];
    let detectedLayout: DetectedImportLayout = 'json_single';

    const pushHookArray = (arr: unknown[]) => {
      arr.forEach((h, i) => {
        if (h && typeof h === 'object') {
          standaloneHooks.push(normalizeHookRecord(h as Record<string, unknown>, i, options.fallbackEpic));
        }
      });
    };

    const isHookOnlyObj = (o: Record<string, unknown>) =>
      ('spokenDevanagari' in o || 'spoken_hi' in o || 'spokenLine' in o || 'spokenHinglish' in o || 'text' in o) &&
      !('scenes' in o);

    if (Array.isArray(parsed)) {
      if (parsed.length === 0) throw new Error('JSON array is empty.');
      const first = parsed[0] as Record<string, unknown>;
      if (first && typeof first === 'object' && isHookOnlyObj(first)) {
        detectedLayout = 'json_hooks';
        pushHookArray(parsed);
      } else {
        detectedLayout = parsed.length > 1 ? 'json_batch' : 'json_single';
        parsed.forEach((item, idx) => {
          if (!item || typeof item !== 'object') return;
          const obj = item as Record<string, unknown>;
          const rawMeta = (obj.documentary || obj.meta || obj.script || obj) as Record<string, unknown>;
          const meta =
            !rawMeta.scriptKey && !rawMeta.script_key && (obj.scriptKey || obj.script_key || obj.storyKey || obj.story_key)
              ? { ...rawMeta, scriptKey: obj.scriptKey || obj.script_key || obj.storyKey || obj.story_key }
              : rawMeta;
          const scenes = Array.isArray(obj.scenes)
            ? obj.scenes
            : Array.isArray((meta as Record<string, unknown>).scenes)
              ? ((meta as Record<string, unknown>).scenes as Record<string, unknown>[])
              : [];
          const hooks = Array.isArray(obj.hooks)
            ? obj.hooks
            : Array.isArray((meta as Record<string, unknown>).hooks)
              ? ((meta as Record<string, unknown>).hooks as Record<string, unknown>[])
              : [];
          scripts.push(finalizeBlueprint(meta, scenes as Record<string, unknown>[], hooks as Record<string, unknown>[], options, idx, warnings));
        });
      }
    } else if (parsed && typeof parsed === 'object') {
      const root = parsed as Record<string, unknown>;
      if (Array.isArray(root.scripts) || Array.isArray(root.stories) || Array.isArray(root.documentaries)) {
        const list = (root.scripts || root.stories || root.documentaries) as Record<string, unknown>[];
        detectedLayout = list.length > 1 ? 'json_batch' : 'json_single';
        list.forEach((item, idx) => {
          const rawMeta = ((item.documentary || item.meta || item.script || item) as Record<string, unknown>) || {};
          const meta =
            !rawMeta.scriptKey && !rawMeta.script_key && (item.scriptKey || item.script_key || item.storyKey || item.story_key)
              ? { ...rawMeta, scriptKey: item.scriptKey || item.script_key || item.storyKey || item.story_key }
              : rawMeta;
          const scenes = Array.isArray(item.scenes)
            ? item.scenes
            : Array.isArray(meta.scenes)
              ? (meta.scenes as Record<string, unknown>[])
              : [];
          const hooks = Array.isArray(item.hooks)
            ? item.hooks
            : Array.isArray(meta.hooks)
              ? (meta.hooks as Record<string, unknown>[])
              : [];
          scripts.push(finalizeBlueprint(meta, scenes as Record<string, unknown>[], hooks as Record<string, unknown>[], options, idx, warnings));
        });
        if (Array.isArray(root.hooks)) pushHookArray(root.hooks);
      } else if (Array.isArray(root.hooks) && !Array.isArray(root.scenes) && !root.documentary && !root.title) {
        detectedLayout = 'json_hooks';
        pushHookArray(root.hooks);
      } else {
        detectedLayout = 'json_single';
        const meta = ((root.documentary || root.meta || root.script || root) as Record<string, unknown>) || {};
        const scenes = Array.isArray(root.scenes)
          ? root.scenes
          : Array.isArray(meta.scenes)
            ? (meta.scenes as Record<string, unknown>[])
            : [];
        const hooks = Array.isArray(root.hooks)
          ? root.hooks
          : Array.isArray(meta.hooks)
            ? (meta.hooks as Record<string, unknown>[])
            : [];
        if (scenes.length === 0 && hooks.length > 0 && !meta.title) {
          detectedLayout = 'json_hooks';
          pushHookArray(hooks);
        } else {
          scripts.push(finalizeBlueprint(meta, scenes as Record<string, unknown>[], hooks as Record<string, unknown>[], options, 0, warnings));
        }
      }
    }

    if (scripts.length === 0 && standaloneHooks.length === 0) {
      throw new Error('JSON did not contain any valid scripts, scenes, or hooks.');
    }

    const totalWords = scripts.reduce((a, s) => a + s.wordCount, 0);
    const totalEstimatedMinutes = Math.round(scripts.reduce((a, s) => a + s.estimatedMinutes, 0) * 10) / 10;

    return {
      detectedFormat: 'json',
      detectedLayout,
      scripts,
      standaloneHooks,
      totalWords,
      totalEstimatedMinutes,
      warnings,
    };
  }

  // CSV path
  const { headers, rows } = parseCsvRecords(trimmed);
  if (rows.length === 0) {
    throw new Error('CSV file must include a header row and at least one data row.');
  }

  const hasRowType = headers.includes('row_type') || headers.includes('type');
  const hasNarration = headers.some((h) =>
    ['narration_hi', 'narration_devanagari', 'narration_hg', 'narration_hinglish', 'narration', 'narrationline', 'script_hi'].includes(h)
  );
  const hasHookColumns = headers.some((h) =>
    ['hook_mood', 'spoken_hi', 'spoken_hg', 'spoken_devanagari', 'spoken_hinglish', 'hook_text'].includes(h)
  );

  const scripts: ParsedImportedScript[] = [];
  const standaloneHooks: ImportedHookItem[] = [];
  let detectedLayout: DetectedImportLayout = 'csv_unified';

  if (hasRowType) {
    detectedLayout = 'csv_unified';
    const groups = new Map<
      string,
      { meta: Record<string, unknown>; hooks: Record<string, unknown>[]; scenes: Record<string, unknown>[] }
    >();

    for (const r of rows) {
      const key = (r.script_key || r.story_key || 'doc_1').trim() || 'doc_1';
      if (!groups.has(key)) {
        groups.set(key, { meta: { script_key: key }, hooks: [], scenes: [] });
      }
      const g = groups.get(key)!;
      const rt = (r.row_type || r.type || '').trim().toLowerCase();
      if (rt === 'meta' || rt === 'metadata' || rt === 'documentary' || rt === 'script') {
        Object.assign(g.meta, r);
      } else if (rt === 'hook' || rt === 'hooks') {
        g.hooks.push(r);
      } else {
        g.scenes.push(r);
      }
    }

    let idx = 0;
    for (const g of groups.values()) {
      if (g.scenes.length === 0 && g.hooks.length > 0 && !g.meta.title) {
        g.hooks.forEach((h, hi) => standaloneHooks.push(normalizeHookRecord(h, hi, options.fallbackEpic)));
      } else {
        scripts.push(finalizeBlueprint(g.meta, g.scenes, g.hooks, options, idx++, warnings));
      }
    }
  } else if (!hasNarration && hasHookColumns) {
    detectedLayout = 'csv_hooks';
    rows.forEach((r, idx) => {
      const hook = normalizeHookRecord(r, idx, options.fallbackEpic);
      if (hook.spokenDevanagari || hook.spokenHinglish) {
        standaloneHooks.push(hook);
      }
    });
  } else {
    detectedLayout = 'csv_scenes';
    const first = rows[0] || {};
    const meta: Record<string, unknown> = {
      title: first.title || first.script_title || options.fallbackTitle || 'Imported Documentary CSV',
      title_hinglish: first.title_hinglish || first.title_hg || first.title || '',
      summary: first.summary || '',
      epic: first.epic || first.series || '',
      pillar: first.pillar || first.category || '',
      language: first.language || first.lang || '',
      source_ref: first.source_ref || first.source || '',
      theme_id: first.theme_id || first.theme || '',
      voice_provider: first.voice_provider || first.voice || '',
      year_tag: first.year_tag || first.year || '',
      real_facts: first.real_facts || '',
      hashtags: first.hashtags || '',
    };
    const inlineHooks: Record<string, unknown>[] = [];
    if (first.spoken_hi || first.hook_hi) {
      inlineHooks.push({
        mood: first.hook_mood || 'question',
        label: first.hook_label || 'Primary Hook',
        spoken_hi: first.spoken_hi || first.hook_hi,
        spoken_hg: first.spoken_hg || first.hook_hg,
        on_screen_text: first.hook_caption || first.on_screen_text,
      });
    }
    scripts.push(finalizeBlueprint(meta, rows, inlineHooks, options, 0, warnings));
  }

  if (scripts.length === 0 && standaloneHooks.length === 0) {
    throw new Error('Could not find valid scenes or hooks in this CSV. Download a Demo CSV to inspect the exact headers.');
  }

  const totalWords = scripts.reduce((a, s) => a + s.wordCount, 0);
  const totalEstimatedMinutes = Math.round(scripts.reduce((a, s) => a + s.estimatedMinutes, 0) * 10) / 10;

  return {
    detectedFormat: 'csv',
    detectedLayout,
    scripts,
    standaloneHooks,
    totalWords,
    totalEstimatedMinutes,
    warnings,
  };
}

/** Builds a structured JSON object for a single documentary blueprint */
export function buildJsonBlueprintPayload(
  bp: MBScriptBlueprint,
  voiceProvider?: MBVoiceId,
  scriptKey?: string
): Record<string, unknown> {
  return {
    ...(scriptKey ? { scriptKey } : {}),
    schemaVersion: '1.0',
    studio: 'Financial Documentary Studio',
    documentary: {
      title: bp.title,
      titleHinglish: bp.titleHinglish || bp.title,
      epic: bp.epic,
      pillar: bp.pillar,
      language: bp.language || 'hi',
      targetMinutes: bp.targetMinutes || Math.max(1, Math.round((bp.durationSec || 600) / 60)),
      yearTag: bp.yearTag || '',
      sourceType: bp.sourceType,
      sourceRef: bp.sourceRef,
      themeId: bp.themeId,
      voiceProvider: voiceProvider || 'edge_neural_madhur',
      aspectRatio: bp.aspectRatio || '16:9',
      hookMood: bp.hookMood,
      summary: bp.seoDescription?.split('\n')[0] || '',
      conceptBreakdownHi: bp.conceptBreakdownHi || '',
      conceptBreakdownHinglish: bp.conceptBreakdownHinglish || '',
      realFacts: bp.realFacts || [],
      thumbnailConcept: bp.thumbnailConcept || null,
      ctaLoopLine: bp.ctaLoopLine,
      ctaLoopLineHinglish: bp.ctaLoopLineHinglish || '',
      hashtags: bp.hashtags || [],
      youtubeTags: bp.youtubeTags || [],
      seoTitle: bp.seoTitle,
      seoDescription: bp.seoDescription,
    },
    hooks: (bp.hooks || []).map((h) => ({
      mood: h.mood,
      label: h.label,
      spokenDevanagari: h.spokenDevanagari || h.spokenLine,
      spokenHinglish: h.spokenHinglish || '',
      onScreenText: h.onScreenText,
      onScreenTextHinglish: h.onScreenTextHinglish || '',
      highlightWords: h.highlightWords || [],
    })),
    scenes: (bp.scenes || []).map((sc, idx) => ({
      sceneIndex: idx + 1,
      label: sc.label,
      role: sc.role,
      durationSec: sc.durationSec,
      timestampRange: sc.timestampRange || '',
      narrationDevanagari: sc.narrationDevanagari || sc.narrationLine,
      narrationHinglish: sc.narrationHinglish || '',
      onScreenCaption: sc.onScreenCaption,
      onScreenCaptionHinglish: sc.onScreenCaptionHinglish || '',
      captionHighlightWords: sc.captionHighlightWords || [],
      visualCue: sc.visualCue || '',
      characters: sc.characters || [],
      shotType: sc.shotType,
      cameraMotion: sc.cameraMotion,
      transition: sc.transition,
      moodTheme: sc.moodTheme,
      imageAssetKey: sc.imageAssetKey || '',
      secondaryImageAssetKey: sc.secondaryImageAssetKey || '',
      imagePrompt: sc.imagePrompt || sc.visualCue || '',
    })),
  };
}

/** Exports any blueprint into clean structured JSON for editing & re-import */
export function exportBlueprintToJson(bp: MBScriptBlueprint, voiceProvider?: MBVoiceId): string {
  return `${JSON.stringify(buildJsonBlueprintPayload(bp, voiceProvider), null, 2)}\n`;
}

const UNIFIED_CSV_HEADERS = [
  'script_key',
  'row_type',
  'scene_index',
  'label',
  'role',
  'duration_sec',
  'timestamp_range',
  'hook_mood',
  'epic',
  'pillar',
  'language',
  'target_minutes',
  'year_tag',
  'source_type',
  'source_ref',
  'theme_id',
  'voice_provider',
  'title',
  'title_hinglish',
  'summary',
  'narration_hi',
  'narration_hg',
  'caption_hi',
  'caption_hg',
  'highlights',
  'visual_cue',
  'image_a',
  'image_b',
  'shot_type',
  'camera_motion',
  'transition',
  'characters',
  'concept_hi',
  'concept_hg',
  'real_facts',
  'hashtags',
  'youtube_tags',
  'thumbnail_headline_hi',
  'thumbnail_headline_hg',
  'thumbnail_visual',
];

export function exportBlueprintToCsv(bp: MBScriptBlueprint, scriptKey = 'doc_1', voiceProvider?: MBVoiceId): string {
  const rows: Array<Record<string, unknown>> = [
    {
      script_key: scriptKey,
      row_type: 'meta',
      hook_mood: bp.hookMood,
      epic: bp.epic,
      pillar: bp.pillar,
      language: bp.language || 'hi',
      target_minutes: bp.targetMinutes || Math.max(1, Math.round((bp.durationSec || 600) / 60)),
      year_tag: bp.yearTag || '',
      source_type: bp.sourceType,
      source_ref: bp.sourceRef,
      theme_id: bp.themeId,
      voice_provider: voiceProvider || 'edge_neural_madhur',
      title: bp.title,
      title_hinglish: bp.titleHinglish || bp.title,
      summary: bp.seoDescription?.split('\n')[0] || '',
      concept_hi: bp.conceptBreakdownHi || '',
      concept_hg: bp.conceptBreakdownHinglish || '',
      real_facts: (bp.realFacts || []).join(' | '),
      hashtags: (bp.hashtags || []).join(' '),
      youtube_tags: (bp.youtubeTags || []).join(' | '),
      thumbnail_headline_hi: bp.thumbnailConcept?.headlineHi || '',
      thumbnail_headline_hg: bp.thumbnailConcept?.headlineHinglish || '',
      thumbnail_visual: bp.thumbnailConcept?.visualScene || '',
    },
  ];

  (bp.hooks || []).forEach((h, i) => {
    rows.push({
      script_key: scriptKey,
      row_type: 'hook',
      scene_index: i + 1,
      label: h.label,
      hook_mood: h.mood,
      narration_hi: h.spokenDevanagari || h.spokenLine,
      narration_hg: h.spokenHinglish || '',
      caption_hi: h.onScreenText,
      caption_hg: h.onScreenTextHinglish || '',
      highlights: (h.highlightWords || []).join(' | '),
    });
  });

  (bp.scenes || []).forEach((sc, i) => {
    rows.push({
      script_key: scriptKey,
      row_type: 'scene',
      scene_index: i + 1,
      label: sc.label,
      role: sc.role,
      duration_sec: sc.durationSec,
      timestamp_range: sc.timestampRange || '',
      narration_hi: sc.narrationDevanagari || sc.narrationLine,
      narration_hg: sc.narrationHinglish || '',
      caption_hi: sc.onScreenCaption,
      caption_hg: sc.onScreenCaptionHinglish || '',
      highlights: (sc.captionHighlightWords || []).join(' | '),
      visual_cue: sc.visualCue || '',
      image_a: sc.imageAssetKey || '',
      image_b: sc.secondaryImageAssetKey || '',
      shot_type: sc.shotType,
      camera_motion: sc.cameraMotion,
      transition: sc.transition,
      characters: (sc.characters || []).join(' | '),
    });
  });

  return serializeCsvRecords(UNIFIED_CSV_HEADERS, rows);
}

/** Realistic 10-minute (24-scene, ~1,350-word) Lehman Brothers 2008 financial documentary blueprint used for Demo JSON & Demo CSV */
function build10MinDemoBlueprint(): MBScriptBlueprint {
  const actScenes: Array<{
    label: string;
    role: MBSceneBeat['role'];
    dur: number;
    hi: string;
    hg: string;
    capHi: string;
    capHg: string;
    cue: string;
    shot: MBShotType;
    motion: MBCameraMotion;
    trans: MBTransition;
  }> = [
    {
      label: 'Cold Open — Midnight on Wall Street',
      role: 'hook',
      dur: 28,
      hi: 'सितंबर 2008 की एक बारिश भरी रविवार रात न्यूयॉर्क के एक शांत काँच के दफ़्तर में 158 साल पुराना वित्तीय साम्राज्य चुपचाप ढह रहा था। लीमन ब्रदर्स के पास उस रात 639 अरब डॉलर की संपत्ति काग़ज़ों पर दर्ज थी, सैकड़ों कार्यालय दुनिया भर में चल रहे थे, फिर भी सोमवार की सुबह बाज़ार खुलने से पहले वह दिवालिया हो चुका था।',
      hg: 'September 2008 ki ek baarish bhari Sunday raat New York ke ek shant glass office mein 158 saal purana financial empire chupchap gir raha tha. Lehman Brothers ke paas us raat 639 billion dollar ke assets papers par darj thay, duniya bhar mein offices chal rahe thay, phir bhi Monday market open se pehle woh bankrupt ho chuka tha.',
      capHi: '158 साल पुराना बैंक एक रात में कैसे डूबा?',
      capHg: '158 saal purana bank ek raat mein kaise dooba?',
      cue: 'Rainy Wall Street financial district dusk wide establishing shot',
      shot: 'establishing_wide',
      motion: 'slow_push',
      trans: 'fade',
    },
    {
      label: 'The Ripple Across Continents',
      role: 'hook',
      dur: 27,
      hi: 'यह सिर्फ़ एक अमेरिकी निवेश बैंक की विफलता या किसी एक बोर्डरूम की ग़लती नहीं थी। कुछ ही दिनों के भीतर टोक्यो से लंदन और मुंबई के शेयर बाज़ारों तक कर्ज़ की नसें जमने लगीं। कंपनियाँ रोज़मर्रा के वेतन देने के लिए भी नक़दी तरसने लगीं, और पूरी दुनिया ने 1929 की महामंदी के बाद का सबसे बड़ा आर्थिक झटका देखा।',
      hg: 'Yeh sirf ek American investment bank ka failure ya ek boardroom ki galti nahi thi. Kuch hi dino mein Tokyo se London aur Mumbai ke stock markets tak credit ki veins freeze hone lagi. Companies daily salary dene ke liye bhi cash ko tarasne lagi, aur poori duniya ne 1929 Depression ke baad sabse bada economic shock dekha.',
      capHi: 'टोक्यो से मुंबई तक कर्ज़ का बाज़ार जम गया',
      capHg: 'Tokyo se Mumbai tak credit market freeze ho gaya',
      cue: 'Global financial trading hall screens pulsing amber and red',
      shot: 'action_midshot',
      motion: 'pan_right',
      trans: 'dissolve',
    },
    {
      label: '1850 — Three Brothers From Bavaria',
      role: 'setup',
      dur: 25,
      hi: 'इस पतन को समझने के लिए हमें 1850 में जाना होगा, जब जर्मनी के बवेरिया से अमेरिका आए तीन प्रवासी भाइयों — हेनरी, इमैनुएल और मेयर लीमन — ने अलबामा के मोंटगोमरी शहर में एक छोटी सी दुकान खोली। पहले वे कपड़े और किराना बेचते थे, फिर किसानों के लिए कपास के व्यापार और दलाली की एक साधारण साझेदारी खड़ी की।',
      hg: 'Is collapse ko samajhne ke liye humein 1850 mein jaana hoga, jab Germany ke Bavaria se America aaye teen bhaiyon Henry, Emanuel aur Mayer Lehman ne Alabama ke Montgomery mein ek chhoti dukaan kholi. Pehle woh kapde aur dry goods bechte thay, phir kisanon ke liye cotton trade aur brokerage ki simple partnership banayi.',
      capHi: '1850 में कपास व्यापार से लीमन ब्रदर्स की शुरुआत',
      capHg: '1850 mein cotton trade se Lehman ki shuruat',
      cue: 'Archival 19th century cotton ledger and vintage brass scale',
      shot: 'artifact_detail',
      motion: 'drift_up',
      trans: 'fade',
    },
    {
      label: 'Rising Through Wars and Booms',
      role: 'setup',
      dur: 25,
      hi: 'आने वाले डेढ़ सौ वर्षों के भीतर वही व्यापार अमेरिका की नई रेल लाइनों, बड़े औद्योगिक कारखानों, रिटेल चेन और आधुनिक निवेश बैंकिंग की रीढ़ बन गया। गृहयुद्ध, 1929 की महामंदी, दो विश्व युद्ध और कई आर्थिक झटकों के बाद भी लीमन ब्रदर्स मज़बूती से खड़ा रहा और वॉल स्ट्रीट के सबसे भरोसेमंद नामों में गिना गया।',
      hg: 'Aane wale 150 saalon ke andar wahi business America ke railroads, bade industrial factories, retail chains aur modern investment banking ki backbone ban gaya. Civil War, 1929 Depression, do World Wars aur kai economic shocks ke baad bhi Lehman mazbooti se khada raha aur Wall Street ke top names mein gina gaya.',
      capHi: '1929 की महामंदी में भी नहीं टूटा लीमन ब्रदर्स',
      capHg: '1929 Great Depression mein bhi tike raha Lehman',
      cue: 'Historic obsidian stone bank columns glowing in warm dusk light',
      shot: 'establishing_wide',
      motion: 'pull_out_reveal',
      trans: 'dissolve',
    },
    {
      label: '2000s Real Estate Mania',
      role: 'setup',
      dur: 26,
      hi: 'लेकिन साल 2000 के डॉटकॉम बबल टूटने के बाद अमेरिका में ब्याज दरें ऐतिहासिक निचले स्तर पर आ गईं। सस्ते पैसे की इस बाढ़ में लाखों लोगों को बिना कड़े आय-प्रमाण या बड़ी शुरुआती नक़दी के घर खरीदने के कर्ज़ बाँटे जाने लगे। वॉल स्ट्रीट की भाषा में इन्हीं उच्च-जोखिम वाले कर्ज़ों को सबप्राइम मॉर्गेज कहा गया।',
      hg: 'Lekin saal 2000 ke dotcom bubble tootne ke baad America mein interest rates historic low par aa gayi. Saste paise ki is baadh mein lakhon logon ko bina strict income proof ya down payment ke home loans baante jaane lage. Wall Street ki bhasha mein inhi high-risk loans ko subprime mortgages kaha gaya.',
      capHi: 'सस्ते कर्ज़ और सबप्राइम मॉर्गेज की बाढ़',
      capHg: 'Cheap loans aur subprime mortgage boom',
      cue: 'Suburban skyline over warm golden twilight architectural horizon',
      shot: 'establishing_wide',
      motion: 'pan_left',
      trans: 'fade',
    },
    {
      label: 'Wall Street Debt Machine',
      role: 'mystery',
      dur: 26,
      hi: 'ज़्यादातर बड़े बैंकों और रेटिंग एजेंसियों को यक़ीन था कि अमेरिका में घरों के दाम पूरे देश में एक साथ कभी नहीं गिरेंगे। इसी भरोसे पर लीमन ब्रदर्स ने हज़ारों छोटे-बड़े जोखिम भरे मॉर्गेज को बड़े वित्तीय बंडलों में पैक किया और उन्हें सुरक्षित रेटिंग दिलवाकर दुनिया भर के पेंशन फंडों व निवेशकों को बेचना शुरू कर दिया।',
      hg: 'Zyadatar bade banks aur rating agencies ko yakeen tha ki America mein ghar ke daam poore desh mein ek saath kabhi nahi girenge. Isi bharose par Lehman Brothers ne hazaron risky mortgages ko bade bundles mein pack kiya aur safe rating dilwakar duniya bhar ke pension funds aur investors ko bechna shuru kar diya.',
      capHi: 'जोखिम भरे कर्ज़ों को बंडलों में पैक किया गया',
      capHg: 'Risky loans ko bundles mein pack kiya gaya',
      cue: 'Clean dark archival diagram showing mortgage tranches layered',
      shot: 'artifact_detail',
      motion: 'zoom_in_punch',
      trans: 'fade',
    },
    {
      label: '30x Leverage Explained Simply',
      role: 'mystery',
      dur: 26,
      hi: 'पर इस कहानी का असली ख़तरा लीवरेज यानी उधार की ताक़त में छिपा था। इसे आसान शब्दों में समझिए: कल्पना कीजिए आपके पास सिर्फ़ एक लाख रुपये की अपनी असली पूँजी है, लेकिन आपने किसी से उनतीस लाख रुपये उधार लेकर पूरे तीस लाख रुपये का एक बड़ा मकान खरीद लिया। यही तीस गुना लीवरेज का खेल था।',
      hg: 'Par is kahani ka asli khatra leverage yaani udhar ki taaqat mein chhipa tha. Ise simple words mein samjhiye: imagine kijiye aapke paas sirf 1 lakh rupaye ki apni poonji hai, par aapne 29 lakh udhar lekar poore 30 lakh ka makaan khareed liya. Yahi 30x leverage ka khel Lehman apne balance sheet par khel raha tha.',
      capHi: '1 लाख की पूँजी पर 30 लाख का उधार दाँव',
      capHg: '1 lakh capital par 30 lakh ka udhar daav',
      cue: 'Balanced scale graphic against deep slate boardroom backdrop',
      shot: 'dramatic_closeup',
      motion: 'slow_push',
      trans: 'dissolve',
    },
    {
      label: 'When 3.5% Wipes Out 100%',
      role: 'mystery',
      dur: 25,
      hi: 'अब इस गणित का दूसरा पहलू देखिए। अगर उस तीस लाख के मकान का दाम पाँच प्रतिशत बढ़ जाए, तो आपका मुनाफ़ा डेढ़ लाख रुपये यानी डेढ़ सौ प्रतिशत दिखता है। लेकिन यदि बाज़ार पलटे और दाम केवल साढ़े तीन प्रतिशत भी गिर जाए, तो आपकी अपनी पूरी एक लाख की असल पूँजी एक झटके में शून्य हो जाती है।',
      hg: 'Ab is ganit ka doosra pehlu dekhiye. Agar us 30 lakh ke ghar ka daam 5 percent badh jaaye, toh aapka profit 1.5 lakh yaani 150 percent dikhta hai. Lekin agar market palat jaaye aur daam sirf 3.5 percent bhi gir jaaye, toh aapki apni poori 1 lakh ki asli poonji ek jhatke mein zero ho jaati hai.',
      capHi: '3.5% गिरावट में पूरी असल पूँजी साफ़',
      capHg: '3.5% fall mein poori real equity zero',
      cue: 'Red market decline line sliding across dark trading glass',
      shot: 'dramatic_closeup',
      motion: 'pan_right',
      trans: 'fade',
    },
    {
      label: 'Short-Term Overnight Funding Trap',
      role: 'mystery',
      dur: 26,
      hi: 'इससे भी ज़्यादा ख़तरनाक एक और ढाँचागत कमज़ोरी थी। लीमन के अरबों डॉलर लंबे समय तक वाणिज्यिक इमारतों, ज़मीन और मुश्किल से बिकने वाले कर्ज़ बंडलों में फँसे थे। दूसरी तरफ़, इस विशाल मशीन को रोज़ चलाने के लिए उसे हर शाम रेपो बाज़ार से सिर्फ़ एक या दो दिन की अवधि वाले छोटे उधार पर निर्भर रहना पड़ता था।',
      hg: 'Isse bhi zyada khatarnak ek structural kamzori thi. Lehman ke billions lambe samay tak commercial buildings, land aur mushkil se bikne wale debt bundles mein phanse thay. Doosri taraf, is massive machine ko roz chalane ke liye har shaam repo market se sirf 1 ya 2 din ke short-term borrowing par depend rehna padta tha.',
      capHi: 'लंबी संपत्ति, लेकिन हर रात का उधार',
      capHg: 'Long-term assets par overnight borrowing',
      cue: 'Nighttime New York skyscraper glowing softly against dark sky',
      shot: 'hero_portrait',
      motion: 'drift_up',
      trans: 'dissolve',
    },
    {
      label: 'Housing Bubbles Start Cracking',
      role: 'mystery',
      dur: 25,
      hi: '2007 के मध्य तक अमेरिका के कई राज्यों में मकानों की क़ीमतें फिसलने लगीं और लाखों कर्ज़दारों की मासिक किस्तें टूटने लगीं। अचानक जिन बंडलों को दुनिया भर के बैंक सुरक्षित सोना समझ रहे थे, कोई उनका सही मूल्य लगाने को तैयार नहीं था। एक के बाद एक सबप्राइम कर्ज़ देने वाली छोटी कंपनियाँ ताला लगाने लगीं और डर गहरा गया।',
      hg: '2007 ke mid tak America ke kai states mein ghar ki keematein phisalne lagi aur lakhon borrowers ki monthly EMIs tootne lagi. Achanak jin bundles ko global banks safe gold samajh rahe thay, koi unka sahi price lagane ko tayyar nahi tha. Ek ke baad ek subprime lenders band hone lage aur darr gehra ho gaya.',
      capHi: '2007 में किस्तें टूटीं और विश्वास डगमगाया',
      capHg: '2007 mein EMIs tooti aur bharosa hila',
      cue: 'Moody crisis lighting over quiet empty modern financial hall',
      shot: 'action_midshot',
      motion: 'pan_left',
      trans: 'fadeblack',
    },
    {
      label: 'Bear Stearns — The Early Warning',
      role: 'twist',
      dur: 26,
      hi: 'मार्च 2008 में वॉल स्ट्रीट की सबसे पुरानी कंपनियों में से एक बेयर स्टर्न्स कुछ ही दिनों में नक़दी संकट की वजह से बिखर गई। आख़िरी पल में अमेरिकी सरकार और जेपी मॉर्गन की आपात मदद से उसे बेहद सस्ते दाम पर खरीदा गया। जैसे ही बेयर स्टर्न्स गिरी, बाज़ार के सट्टेबाज़ों और उधारदाताओं की नज़र तुरंत अगली कमज़ोर कड़ी लीमन पर टिक गई।',
      hg: 'March 2008 mein Wall Street ki sabse purani firms mein se ek Bear Stearns kuch hi dino mein cash crunch se bikhar gayi. Last moment par US government aur JPMorgan ki emergency madad se use behad saste daam par khareeda gaya. Jaise hi Bear Stearns giri, market ki nazar turant agli kamzor kadi Lehman par tik gayi.',
      capHi: 'मार्च 2008: बेयर स्टर्न्स के बाद अगला निशाना लीमन',
      capHg: 'March 2008: Bear Stearns ke baad target Lehman',
      cue: 'Executive boardroom table bathed in stark crimson emergency contrast',
      shot: 'duo_confrontation',
      motion: 'zoom_in_punch',
      trans: 'fadeblack',
    },
    {
      label: 'Inside Repo 105',
      role: 'twist',
      dur: 27,
      hi: 'दिवालियापन के बाद न्यूयॉर्क अदालत के नियुक्त परीक्षक एंटन वालुकास की जाँच रिपोर्ट ने एक चौंकाने वाला हिसाब-किताब उजागर किया, जिसे रेपो 105 कहा गया। हर तिमाही के वित्तीय नतीजे सार्वजनिक होने से ठीक पहले लीमन अपने पचास अरब डॉलर तक के कर्ज़ और संपत्तियों को अस्थायी रूप से बिक्री दिखाकर बहीखाते से बाहर निकाल देता था।',
      hg: 'Bankruptcy ke baad US court ke examiner Anton Valukas ki report ne ek shocking accounting trick reveal ki, jise Repo 105 kaha gaya. Har quarter results public hone se theek pehle Lehman apne $50 billion tak ke debt aur assets ko temporarily sale dikhakar balance sheet se bahar nikaal deta tha.',
      capHi: 'तिमाही से ठीक पहले रेपो 105 का हिसाब-किताब',
      capHg: 'Quarter end par Repo 105 ka window dressing',
      cue: 'Macro shot of aged accounting ledger page under sharp desk light',
      shot: 'artifact_detail',
      motion: 'slow_push',
      trans: 'dissolve',
    },
    {
      label: 'Window Dressing The Balance Sheet',
      role: 'twist',
      dur: 26,
      hi: 'इस अस्थायी सौदे के कारण जब तिमाही के आँकड़े छपते, तो निवेशकों और क्रेडिट एजेंसियों को लगता कि बैंक ने अपना उधार और जोखिम काफ़ी कम कर लिया है। लेकिन नतीजे जारी होने के कुछ ही दिनों बाद लीमन उसी संपत्ति को पहले से तय शर्त पर वापस खरीद लेता था, और असली कर्ज़ फिर बहीखाते पर लौट आता था।',
      hg: 'Is temporary deal ki wajah se jab quarterly figures chhapte, toh investors aur credit agencies ko lagta ki bank ne apna debt kaafi kam kar liya hai. Lekin results aane ke kuch hi dino baad Lehman unhi assets ko fixed terms par wapas khareed leta tha, aur asli karz phir books par laut aata tha.',
      capHi: 'बैलेंस शीट साफ दिखती रही, असली कर्ज़ छिपा रहा',
      capHg: 'Balance sheet clean dikhi par asli karz bana raha',
      cue: 'Archival ledger shadows sweeping across clean dark obsidian desk',
      shot: 'dramatic_closeup',
      motion: 'pan_right',
      trans: 'fade',
    },
    {
      label: 'June 2008 Losses Mount',
      role: 'twist',
      dur: 25,
      hi: 'फिर आया जून 2008, जब लीमन ब्रदर्स को पहली बार 2.8 अरब डॉलर का भारी तिमाही नुकसान दर्ज करना पड़ा और मुख्य वित्तीय अधिकारी को पद छोड़ना पड़ा। शेयर की क़ीमत तेज़ी से टूटने लगी। दुनिया भर के अन्य बैंकों और बड़े मनी मार्केट फंडों ने घबराकर रातोंरात पैसा उधार देने के नियम सख़्त कर दिए और गारंटी की माँग बढ़ा दी।',
      hg: 'Phir aaya June 2008, jab Lehman Brothers ko pehli baar 2.8 billion dollar ka heavy quarterly loss report karna pada aur top CFO ko hatna pada. Share price tezi se girne lagi. Duniya bhar ke banks aur money market funds ne ghabrakar overnight lending tight kar di aur extra collateral maangna shuru kar diya.',
      capHi: '2.8 अरब डॉलर के घाटे से उधारदाताओं में घबराहट',
      capHg: '$2.8B quarterly loss se lenders mein darr',
      cue: 'Dark glass corporate towers reflecting storm clouds at twilight',
      shot: 'establishing_wide',
      motion: 'pull_out_reveal',
      trans: 'dissolve',
    },
    {
      label: 'Desperate Search For A Buyer',
      role: 'twist',
      dur: 26,
      hi: 'साल 2008 की गर्मियों में लीमन के लंबे समय से सीईओ रहे रिचर्ड फ़ल्ड ने दक्षिण कोरिया के सरकारी बैंक, मध्य-पूर्व के निवेश फंडों और बड़े अमेरिकी बैंकों से लेकर वॉरेन बफेट तक दरवाज़ा खटखटाया। लेकिन जैसे-जैसे खरीदार बहीखाते में छिपी ज़मीन और मॉर्गेज संपत्तियों के संभावित नुकसान देखते, कोई भी पूरा जोखिम उठाने को तैयार नहीं हुआ।',
      hg: '2008 ki garmiyon mein CEO Richard Fuld ne South Korea Development Bank, Middle East funds aur bade American banks se lekar Warren Buffett tak baat ki. Par jaise-jaise buyers balance sheet mein phanse real estate aur mortgage losses dekhte, koi bhi poora risk uthane ko tayyar nahi hua.',
      capHi: 'बड़े खरीदारों ने बहीखाते देखकर हाथ खींचे',
      capHg: 'Bade buyers ne losses dekhkar haath kheench liye',
      cue: 'Silent glass executive corridor bathed in cool indigo twilight',
      shot: 'hero_portrait',
      motion: 'pan_left',
      trans: 'fade',
    },
    {
      label: 'September 12 Weekend At The Fed',
      role: 'reveal',
      dur: 27,
      hi: 'शुक्रवार 12 सितंबर की शाम न्यूयॉर्क फेडरल रिजर्व के ऐतिहासिक भवन में वॉल स्ट्रीट के सभी बड़े बैंकों के प्रमुखों को एक आपात बैठक के लिए बुलाया गया। अमेरिकी वित्त मंत्री हैंक पॉलसन और फेड अधिकारियों ने साफ़ चेतावनी दी कि सरकार इस बार करदाताओं के पैसे से बेलआउट नहीं देगी, और सोमवार सुबह टोक्यो बाज़ार खुलने से पहले केवल 48 घंटे हैं।',
      hg: 'Friday 12 September ki shaam New York Federal Reserve ki historic building mein Wall Street ke sabhi bade banks ke CEOs ko emergency meeting mein bulaya gaya. US Treasury Secretary Hank Paulson ne saaf keh diya ki is baar government bailout nahi degi, aur Monday morning Tokyo market open hone se pehle sirf 48 ghante bache hain.',
      capHi: 'शुक्रवार शाम फेड में 48 घंटे की आपात बैठक',
      capHg: 'Friday evening Fed mein 48-hour crisis meeting',
      cue: 'Vault pillars and marble corridors under dramatic spotlight',
      shot: 'duo_confrontation',
      motion: 'slow_push',
      trans: 'fadeblack',
    },
    {
      label: 'Barclays Deal Collapses Over Legal Hurdle',
      role: 'reveal',
      dur: 26,
      hi: 'रविवार दोपहर जब बैंक ऑफ़ अमेरिका ने लीमन को छोड़कर मेरिल लिंच को खरीद लिया, तब एकमात्र उम्मीद ब्रिटिश बैंक बार्कलेज़ बची थी। पूरे दिन काग़ज़ात तैयार हुए, लेकिन ब्रिटिश वित्तीय नियामक संस्था ने बिना शेयरधारकों की मंज़ूरी के गारंटी देने से इनकार कर दिया। शाम होते-होते यह आख़िरी बचाव सौदा भी कानूनी बाधा में टूट गया।',
      hg: 'Sunday dopahar jab Bank of America ne Lehman ko chhodkar Merrill Lynch ko khareed liya, tab akeli umeed British bank Barclays bachi thi. Poore din papers tayyar hue, par UK regulator FSA ne shareholders ki vote ke bina guarantee dene se mana kar diya. Shaam hote-hote yeh aakhiri rescue deal bhi toot gayi.',
      capHi: 'आखिरी बार्कलेज़ सौदा कानूनी बाधा से टूटा',
      capHg: 'Aakhiri Barclays deal regulatory approval par tooti',
      cue: 'Dramatic dark shadow cutting across empty boardroom chair',
      shot: 'dramatic_closeup',
      motion: 'zoom_in_punch',
      trans: 'dissolve',
    },
    {
      label: 'Monday September 15 — Chapter 11',
      role: 'reveal',
      dur: 27,
      hi: 'अंततः सोमवार 15 सितंबर 2008 को तड़के 1 बजकर 45 मिनट पर लीमन ब्रदर्स ने अमेरिकी इतिहास का सबसे बड़ा दिवालियापन आवेदन यानी चैप्टर 11 दाख़िल कर दिया। दस्तावेज़ों में लगभग 639 अरब डॉलर की कुल संपत्ति और 619 अरब डॉलर के कर्ज़ दर्ज थे — एक ऐसा आँकड़ा जिसने पूरी वैश्विक वित्तीय प्रणाली की नींव हिला दी।',
      hg: 'Aakhirkaar Monday 15 September 2008 ko subah 1:45 AM par Lehman Brothers ne American history ki sabse badi Chapter 11 bankruptcy file kar di. Documents mein lagbhag 639 billion dollar ke assets aur 619 billion dollar ka debt darj tha — ek aisa aakda jisne poori global financial system ki neev hila di.',
      capHi: '15 सितंबर 2008: 639 अरब डॉलर का दिवालियापन',
      capHg: '15 Sept 2008: $639B historic bankruptcy filing',
      cue: 'Archival black-and-gold headline plate showing September 15 2008',
      shot: 'artifact_detail',
      motion: 'drift_up',
      trans: 'fadeblack',
    },
    {
      label: 'Boxes On The Sidewalk',
      role: 'reveal',
      dur: 25,
      hi: 'सूरज उगने के कुछ ही घंटों में दुनिया भर में पच्चीस हज़ार कर्मचारियों की नौकरियाँ और उनके जीवन की योजनाएँ अधर में लटक गईं। मीडिया कैमरों ने न्यूयॉर्क और लंदन में गत्ते के डिब्बों में अपनी निजी चीज़ें समेटकर दफ़्तर से बाहर निकलते बैंक कर्मियों की तस्वीरें दिखाईं, जो उस पूरे आर्थिक संकट का प्रतीक बन गईं।',
      hg: 'Suraj uggne ke kuch hi ghanton mein duniya bhar mein 25,000 employees ki jobs aur career plans hawa mein latak gaye. Media cameras ne New York aur London mein cardboard boxes mein apna saman lekar office se nikalte bankers ki tasveerein dikhayi, jo 2008 global crisis ka sabse emotional symbol ban gayi.',
      capHi: '25,000 कर्मचारियों का करियर एक सुबह थम गया',
      capHg: '25,000 employees ki duniya ek morning ruk gayi',
      cue: 'Calm street-level documentary perspective outside stone lobby',
      shot: 'action_midshot',
      motion: 'pan_right',
      trans: 'dissolve',
    },
    {
      label: 'The Reserve Primary Fund Breaks The Buck',
      role: 'reveal',
      dur: 27,
      hi: 'असली सुनामी अगले ही दिन 16 सितंबर को आई, जब आम बचतकर्ताओं द्वारा नक़दी जितना सुरक्षित माने जाने वाले रिजर्व प्राइमरी मनी मार्केट फंड के पास लीमन के बॉन्ड निकले और उसके एक डॉलर वाले शेयर की क़ीमत गिरकर 97 सेंट पर आ गई। पूरी दुनिया के बैंकों ने एक-दूसरे को उधार देना बंद कर दिया और एआईजी तक को सरकार को बचाना पड़ा।',
      hg: 'Asli tsunami agle din 16 September ko aayi, jab cash jitna safe maane jaane wale Reserve Primary Money Market Fund ke paas Lehman ke bonds nikle aur uske $1 share ki value girkar 97 cents par aa gayi. Global banks ne ek-doosre ko loan dena band kar diya aur agle hi din AIG ko emergency rescue karna pada.',
      capHi: 'जब सबसे सुरक्षित नक़द फंड भी घाटे में गया',
      capHg: 'Jab sabse safe money fund bhi $1 se neeche gira',
      cue: 'Gold vault bars dimmed behind heavy shadow crisis lines',
      shot: 'dramatic_closeup',
      motion: 'slow_push',
      trans: 'fade',
    },
    {
      label: 'Global Recession & India Impact',
      role: 'reveal',
      dur: 26,
      hi: 'इस झटके का असर सिर्फ़ वॉल स्ट्रीट या अमेरिका तक सीमित नहीं रहा। दुनिया भर में लाखों घर नीलाम हुए, बेरोज़गारी दशकों के शिखर पर पहुँची, विश्व व्यापार सिकुड़ गया और विदेशी संस्थागत निवेशकों के पैसा निकालने से भारतीय सेंसेक्स भी साल 2008 में अपने शीर्ष स्तर से लगभग साठ प्रतिशत नीचे फिसल गया।',
      hg: 'Is jhatke ka asar sirf Wall Street ya America tak seemit nahi raha. Duniya bhar mein lakhon ghar neelam hue, unemployment peak par pahunchi, global trade ruk gaya aur foreign investors ke paisa nikaalne se Indian Sensex bhi 2008 mein apne peak se lagbhag 60 percent neeche phisal gaya.',
      capHi: 'भारतीय सेंसेक्स भी अपने शीर्ष से 60% तक गिरा',
      capHg: 'Indian Sensex bhi apne peak se ~60% gira',
      cue: 'Mumbai skyline dusk mist mirroring Wall Street glass towers',
      shot: 'establishing_wide',
      motion: 'pull_out_reveal',
      trans: 'dissolve',
    },
    {
      label: 'Rules Rewritten — Dodd-Frank & Capital',
      role: 'cta',
      dur: 25,
      hi: '2008 की इस तबाही के बाद अमेरिका और यूरोप से लेकर भारत के रिज़र्व बैंक तक ने बैंकिंग के नियम हमेशा के लिए बदल दिए। डॉड-फ्रैंक और बेसल-तीन जैसे कड़े कानून लागू हुए, बैंकों के लिए अनिवार्य नक़द पूँजी बढ़ाई गई, नियमित स्ट्रेस टेस्ट अनिवार्य किए गए और अत्यधिक लीवरेज की सीमाएँ कसी गईं।',
      hg: '2008 ki is tabahi ke baad America aur Europe se lekar RBI tak duniya bhar mein banking rules hamesha ke liye badal gaye. Dodd-Frank aur Basel III jaise strict laws aaye, banks ke liye mandatory cash reserve badhaya gaya, regular stress tests shuru hue aur extreme leverage limits tight ki gayi.',
      capHi: '2008 के बाद बैंकिंग के नियम हमेशा के लिए बदले',
      capHg: '2008 ke baad global banking rules badal gaye',
      cue: 'Clean architectural vault pillars illuminated by steady dawn light',
      shot: 'divine_reveal',
      motion: 'pan_left',
      trans: 'fade',
    },
    {
      label: 'Golden Rule For Every Investor',
      role: 'cta',
      dur: 26,
      hi: 'एक आम निवेशक, कारोबारी और परिवार के लिए इस इतिहास का सबसे बड़ा सबक बेहद साफ़ है: तेज़ी के दौर में काग़ज़ी मुनाफ़ा देखकर कभी भी अपनी क्षमता से ज़्यादा अंधा उधार मत लीजिए। क्योंकि अच्छे दिनों में लीवरेज आपको हीरो बनाता है, पर संकट के दिन सिर्फ़ असली नक़दी और कम क़र्ज़ ही आपको ज़िंदा रखते हैं।',
      hg: 'Ek aam investor, business owner aur parivar ke liye is itihas ka sabse bada sabak saaf hai: boom ke daur mein paper profit dekhkar kabhi apni capacity se zyada andha udhar mat lijiye. Kyunki achhe dino mein leverage hero banata hai, par crisis ke din sirf real cash aur low debt hi aapko zinda rakhte hain.',
      capHi: 'संकट के दिन सिर्फ़ असली नक़दी ही बचाती है',
      capHg: 'Crisis ke din sirf real cash hi aapko bachata hai',
      cue: 'Warm golden light balancing solid gold ledger frame',
      shot: 'hero_portrait',
      motion: 'slow_push',
      trans: 'fade',
    },
    {
      label: 'Closing Documentary Outro',
      role: 'cta',
      dur: 22,
      hi: 'याद रखिए, अर्थव्यवस्था में कोई भी बड़ा पतन एक दिन में पैदा नहीं होता — वह वर्षों की अनदेखी, गलत प्रोत्साहन और छिपे हुए क़र्ज़ के बाद बस एक रात में दुनिया को दिखाई देता है। ऐसे ही गहरे और तथ्यात्मक आर्थिक विश्लेषण के लिए Financial Documentary Studio को सब्सक्राइब ज़रूर करें।',
      hg: 'Yaad rakhiye, economy mein koi bhi bada collapse ek din mein paida nahi hota — woh saalon ki andekhi, galat incentives aur chhipe hue karz ke baad bas ek raat mein duniya ko dikhai deta hai. Aise hi factual financial documentaries ke liye Financial Documentary Studio ko subscribe zaroor karein.',
      capHi: 'सब्सक्राइब करें Financial Documentary Studio',
      capHg: 'Subscribe karein Financial Documentary Studio',
      cue: 'Calm wide archival hall with soft amber rim glow',
      shot: 'establishing_wide',
      motion: 'pull_out_reveal',
      trans: 'fade',
    },
  ];

  const demoAssetPairs: Array<[string, string]> = [
    ['fin_builtin_wallstreet_hall', 'fin_builtin_market_crash'],
    ['fin_builtin_market_crash', 'fin_builtin_modern_tower'],
    ['fin_builtin_currency_archive', 'fin_builtin_gold_vault'],
    ['fin_builtin_wallstreet_hall', 'fin_builtin_exec_boardroom'],
    ['fin_builtin_modern_tower', 'fin_builtin_currency_archive'],
    ['fin_builtin_exec_boardroom', 'fin_builtin_market_crash'],
    ['fin_builtin_gold_vault', 'fin_builtin_currency_archive'],
    ['fin_builtin_market_crash', 'fin_builtin_wallstreet_hall'],
    ['fin_builtin_modern_tower', 'fin_builtin_exec_boardroom'],
    ['fin_builtin_currency_archive', 'fin_builtin_market_crash'],
    ['fin_builtin_exec_boardroom', 'fin_builtin_wallstreet_hall'],
    ['fin_builtin_currency_archive', 'fin_builtin_gold_vault'],
    ['fin_builtin_market_crash', 'fin_builtin_currency_archive'],
    ['fin_builtin_wallstreet_hall', 'fin_builtin_modern_tower'],
    ['fin_builtin_exec_boardroom', 'fin_builtin_modern_tower'],
    ['fin_builtin_gold_vault', 'fin_builtin_wallstreet_hall'],
    ['fin_builtin_exec_boardroom', 'fin_builtin_market_crash'],
    ['fin_builtin_currency_archive', 'fin_builtin_wallstreet_hall'],
    ['fin_builtin_modern_tower', 'fin_builtin_market_crash'],
    ['fin_builtin_gold_vault', 'fin_builtin_market_crash'],
    ['fin_builtin_mumbai_skyline', 'fin_builtin_market_crash'],
    ['fin_builtin_gold_vault', 'fin_builtin_wallstreet_hall'],
    ['fin_builtin_currency_archive', 'fin_builtin_gold_vault'],
    ['fin_builtin_wallstreet_hall', 'fin_builtin_currency_archive'],
  ];

  let cursor = 0;
  const scenes: MBSceneBeat[] = actScenes.map((s, idx) => {
    const start = cursor;
    const end = cursor + s.dur;
    cursor = end;
    const [shotA, shotB] = demoAssetPairs[idx % demoAssetPairs.length];
    return {
      sceneIndex: idx + 1,
      label: s.label,
      role: s.role,
      hookShift: s.role === 'twist' || idx === 1,
      durationSec: s.dur,
      timestampRange: formatTimestampRange(start, end),
      narrationLine: s.hi,
      narrationDevanagari: s.hi,
      narrationHinglish: s.hg,
      onScreenCaption: s.capHi,
      onScreenCaptionHinglish: s.capHg,
      captionHighlightWords: extractAutoHighlights(s.capHi),
      visualCue: s.cue,
      characters: ['wall_street', 'market_crash', 'central_bank'],
      shotType: s.shot,
      cameraMotion: s.motion,
      transition: s.trans,
      moodTheme: 'crisis_crimson',
      cropPreset: VALID_CROPS[idx % VALID_CROPS.length],
      imageAssetKey: shotA,
      secondaryImageAssetKey: shotB,
      secondaryCropPreset: VALID_CROPS[(idx + 2) % VALID_CROPS.length],
      imagePrompt: s.cue,
    };
  });

  const title = 'Lehman Brothers 2008: 158 साल पुराना बैंक एक रात में 639 अरब डॉलर के साथ कैसे डूबा?';
  const titleHinglish = 'Lehman Brothers 2008: 158 saal purana bank ek raat mein $639B ke saath kaise dooba?';
  const summary =
    'A complete 10-minute Hindi & Hinglish documentary examining 30x leverage, overnight repo funding, Repo 105 accounting, and the September 15, 2008 collapse.';
  const ctaHi = 'ऐसे ही तथ्यात्मक आर्थिक और बिज़नेस डॉक्यूमेंट्री के लिए Financial Documentary Studio को सब्सक्राइब करें।';
  const ctaHg = 'Aise hi factual financial documentaries ke liye Financial Documentary Studio ko subscribe karein.';

  const hooks: MBHookOption[] = [
    {
      index: 0,
      mood: 'strange',
      label: 'Primary Curiosity Cold Open',
      spokenLine: actScenes[0].hi,
      spokenDevanagari: actScenes[0].hi,
      spokenHinglish: actScenes[0].hg,
      onScreenText: '158 साल का बैंक 1 रात में डूबा',
      onScreenTextHinglish: '158-Year Bank Dead In 1 Night',
      highlightWords: ['158', '639', 'दिवालिया'],
    },
    {
      index: 1,
      mood: 'twist',
      label: 'Accounting Secret Hook',
      spokenLine:
        'तिमाही के नतीजे आने से ठीक पहले लीमन ब्रदर्स अपने अरबों डॉलर के कर्ज़ को काग़ज़ों से गायब दिखा देता था — लेकिन रेपो 105 नाम का वह खेल 15 सितंबर 2008 को खत्म हो गया।',
      spokenDevanagari:
        'तिमाही के नतीजे आने से ठीक पहले लीमन ब्रदर्स अपने अरबों डॉलर के कर्ज़ को काग़ज़ों से गायब दिखा देता था — लेकिन रेपो 105 नाम का वह खेल 15 सितंबर 2008 को खत्म हो गया।',
      spokenHinglish:
        'Quarter results se theek pehle Lehman Brothers apne billions ka debt papers se gayab dikha deta tha — par Repo 105 naam ka woh khel 15 September 2008 ko khatam ho gaya.',
      onScreenText: 'रेपो 105 का छिपा सच',
      onScreenTextHinglish: 'THE REPO 105 SECRET',
      highlightWords: ['रेपो', '105', '2008'],
    },
    {
      index: 2,
      mood: 'question',
      label: 'Everyday Leverage Question',
      spokenLine:
        'अगर आपके पास एक लाख रुपये हों और आप तीस लाख का उधार लेकर मकान खरीद लें, तो साढ़े तीन प्रतिशत गिरावट भी आपको दिवालिया बना देगी — यही 2008 में वॉल स्ट्रीट पर हुआ।',
      spokenDevanagari:
        'अगर आपके पास एक लाख रुपये हों और आप तीस लाख का उधार लेकर मकान खरीद लें, तो साढ़े तीन प्रतिशत गिरावट भी आपको दिवालिया बना देगी — यही 2008 में वॉल स्ट्रीट पर हुआ।',
      spokenHinglish:
        'Agar aapke paas 1 lakh hon aur aap 30 lakh ka loan lekar ghar khareed lein, toh 3.5% girawat bhi aapko bankrupt kar degi — yahi 2008 mein Wall Street par hua.',
      onScreenText: '30x उधार का ख़तरनाक गणित',
      onScreenTextHinglish: '30X LEVERAGE TRAP',
      highlightWords: ['तीस', 'लाख', '2008'],
    },
  ];

  const seo = buildMultiPlatformSeoPack({
    title,
    summary,
    epic: 'crises',
    pillar: 'market_crashes',
    sourceType: 'public_filing',
    sourceRef: 'U.S. Bankruptcy Court SDNY Anton Valukas Examiner Report (2010)',
    characters: ['wall_street', 'market_crash', 'central_bank'],
    hookLine: hooks[0].spokenLine,
    ctaLoopLine: ctaHi,
  });

  return {
    title,
    titleHinglish,
    epic: 'crises',
    pillar: 'market_crashes',
    sourceType: 'public_filing',
    sourceRef: 'U.S. Bankruptcy Court SDNY Anton Valukas Examiner Report (2010)',
    language: 'hi',
    artStyle: 'cinematic_documentary',
    durationSec: 600,
    targetMinutes: 10,
    yearTag: '2008',
    aspectRatio: '16:9',
    hookMood: 'strange',
    selectedHookIndex: 0,
    themeId: 'crisis_crimson',
    characters: ['wall_street', 'market_crash', 'central_bank'],
    hooks,
    ctaLoopLine: ctaHi,
    ctaLoopLineHinglish: ctaHg,
    conceptBreakdownHi:
      'लीवरेज (Leverage): कम पूँजी पर भारी उधार लेकर बड़ा दाँव लगाना। मुनाफ़ा कई गुना बढ़ता है, लेकिन मामूली गिरावट भी पूरी पूँजी समाप्त कर देती है।',
    conceptBreakdownHinglish:
      'Leverage: Kam apni poonji par heavy udhar lekar bada asset khareedna. Profit multiply hota hai, par chhoti girawat bhi poori equity khatam kar deti hai.',
    realFacts: [
      'Lehman Brothers was founded in 1850 in Montgomery, Alabama before expanding into global investment banking.',
      'On September 15, 2008, Lehman Brothers filed Chapter 11 bankruptcy listing roughly $639 billion in assets and $619 billion in debt.',
      'The 2010 court examiner report by Anton Valukas documented Repo 105 transactions used near quarter-ends.',
    ],
    thumbnailConcept: {
      visualScene: 'Dramatic Wall Street dusk architectural corridor with crimson lighting and 2008 archive date stamp',
      headlineHi: '639 अरब डॉलर एक रात में कैसे डूबे?',
      headlineHinglish: '2008: $639B BANK COLLAPSE',
      emotionCue: 'strange',
      colorScheme: 'Deep charcoal black background, sharp crimson accent bar, crisp white headline',
    },
    seoTitle: seo.seoTitle,
    seoTitleHinglish: `${titleHinglish} | Financial Documentary Studio`,
    seoDescription: seo.seoDescription,
    seoDescriptionHinglish: `${summary}\n\n${ctaHg}`,
    hashtags: seo.hashtags,
    youtubeTags: seo.youtubeTags,
    socialSeo: seo.socialSeo,
    scenes,
    generator: 'curated_vault',
  };
}

function buildSecondDemoBlueprint(): MBScriptBlueprint {
  const actScenes: Array<{
    label: string;
    role: MBSceneBeat['role'];
    dur: number;
    hi: string;
    hg: string;
    capHi: string;
    capHg: string;
    cue: string;
    shot: MBShotType;
    motion: MBCameraMotion;
    trans: MBSceneBeat['transition'];
  }> = [
    {
      label: 'April 1992 — Dalal Street Halt',
      role: 'hook',
      dur: 24,
      hi: 'अप्रैल उन्नीस सौ बानवे में मुंबई के दलाल स्ट्रीट पर सेंसेक्स चार हजार चार सौ के रिकॉर्ड शिखर पर झूम रहा था — लेकिन किसी को अंदाज़ा नहीं था कि बैंकों की तिजोरी से निकला एक काग़ज़ी पन्ना पूरे भारतीय बाज़ार को हिलाने वाला है।',
      hg: 'April 1992 mein Mumbai ke Dalal Street par Sensex 4,400 ke record peak par jhoom raha tha — par kisi ko andaza nahi tha ki banks ki vault se nikla ek kagazi slip poore Indian market ko hilane wala hai.',
      capHi: 'अप्रैल 1992: 4,400 पर झूमता सेंसेक्स',
      capHg: 'April 1992: Sensex 4,400 Peak',
      cue: 'Vintage Mumbai Dalal Street trading ring with glowing ticker board',
      shot: 'establishing_wide',
      motion: 'zoom_in_punch',
      trans: 'dissolve',
    },
    {
      label: 'What Was SLR & Ready Forward Deal',
      role: 'setup',
      dur: 26,
      hi: 'उस दौर में भारत के हर सरकारी और निजी बैंक को अपनी जमा पूँजी का एक बड़ा हिस्सा सरकारी बॉन्ड में रखना अनिवार्य था जिसे एसएलआर कहा जाता था। बैंक आपस में पंद्रह दिन के लिए बॉन्ड गिरवी रखकर नक़दी उधार लेते थे, जिसे रेडी फॉरवर्ड डील कहते थे।',
      hg: 'Us daur mein Bharat ke har bank ko apni deposits ka ek bada hissa government bonds mein rakhna zaroori tha jise SLR kehte the. Banks aapas mein 15 din ke liye bonds girvi rakhkar cash udhar lete the, jise Ready Forward deal kaha jata tha.',
      capHi: 'बैंकों के बीच रेडी फॉरवर्ड बॉन्ड डील',
      capHg: 'Ready Forward Bond Deals',
      cue: 'Archive ledger desk showing Indian Treasury bond certificates and stamp seals',
      shot: 'artifact_detail',
      motion: 'slow_push',
      trans: 'smoothleft',
    },
    {
      label: 'The Bank Receipt Loophole',
      role: 'mystery',
      dur: 27,
      hi: 'असली बॉन्ड के बजाय बैंक एक अस्थायी रसीद जारी करते थे — बैंक रिसीट या बीआर। काग़ज़ पर नियम यह था कि एक बैंक दूसरे बैंक को पैसा तभी देगा जब पीछे सरकारी प्रतिभूति मौजूद हो, लेकिन सत्यापन की प्रणाली पूरी तरह मैनुअल रजिस्टरों पर टिकी थी।',
      hg: 'Asli bonds ke bajay banks ek temporary receipt jaari karte the — Bank Receipt ya BR. Rules ke mutabik ek bank doosre ko paisa tabhi deta tha jab peeche government security ho, par verification system poori tarah manual registers par tika tha.',
      capHi: 'मैनुअल रजिस्टर और बैंक रिसीट का खेल',
      capHg: 'Manual Ledger & Bank Receipts',
      cue: 'Close-up of stamped Bank Receipt paper next to fountain pen and ledger book',
      shot: 'artifact_detail',
      motion: 'pan_right',
      trans: 'fade',
    },
    {
      label: 'Brokers Step In As Intermediaries',
      role: 'setup',
      dur: 25,
      hi: 'दो बैंकों के बीच सौदा मिलाने के लिए दलाल मध्यस्थ बनते थे। लेकिन धीरे-धीरे बैंकों ने चेक सीधे दूसरे बैंक के नाम बनाने के बजाय ब्रोकर के व्यक्तिगत खाते में जमा करना शुरू कर दिया, और यहीं से बैंकिंग की नक़दी शेयर बाज़ार में मुड़ने लगी।',
      hg: 'Do banks ke beech deal milane ke liye brokers middlemen bante the. Par dheere-dheere banks ne cheque seedhe doosre bank ke naam banane ke bajay broker ke personal account mein jama karna shuru kar diya, aur yahin se banking cash stock market mein mudne laga.',
      capHi: 'बैंक का पैसा ब्रोकर के खाते में पहुँचा',
      capHg: 'Bank Cash Routed To Broker Accounts',
      cue: 'Corporate executive corridor with briefcases and telephone desk',
      shot: 'duo_confrontation',
      motion: 'pan_left',
      trans: 'wipeleft',
    },
    {
      label: 'Fake Bank Receipts Without Backing',
      role: 'mystery',
      dur: 28,
      hi: 'जल्द ही कुछ छोटे निजी और सहकारी बैंकों ने बिना किसी असली सरकारी बॉन्ड के कोरी बैंक रिसीट जारी करना शुरू कर दिया। उधार की यह नक़दी पंद्रह दिन के लिए ब्रोकरों को मिल जाती थी, जिसे वे शेयर बाज़ार में चुनिंदा कंपनियों के शेयर खरीदने में झोंक देते थे।',
      hg: 'Jald hi kuch chhote banks ne bina kisi asli government bond ke blank Bank Receipts jaari karna shuru kar diya. Udhar ka yeh cash 15 din ke liye brokers ko mil jata tha, jise woh stock market mein chune hue shares khareedne mein laga dete the.',
      capHi: 'बिना बॉन्ड के कोरी बैंक रिसीट जारी हुईं',
      capHg: 'Unbacked Blank Bank Receipts',
      cue: 'Sovereign bullion vault doors cracked open with papers spilling across stone floor',
      shot: 'dramatic_closeup',
      motion: 'slow_push',
      trans: 'dissolve',
    },
    {
      label: '1991 Economic Liberalisation Spark',
      role: 'setup',
      dur: 25,
      hi: 'उन्नीस सौ इक्यानवे के आर्थिक सुधारों ने विदेशी और घरेलू निवेशकों में नया उत्साह भरा था। उद्योगों से लाइसेंस राज हट रहा था, कॉर्पोरेट मुनाफ़ा बढ़ने की उम्मीद थी, और हर शहर का मध्यवर्गीय परिवार पहली बार शेयर बाज़ार में पैसा लगाने को बेताब था।',
      hg: '1991 ke economic reforms ne investors mein naya utsah bhara tha. Industries se Licence Raj hat raha tha, corporate profits badhne ki ummeed thi, aur har shehar ka middle-class parivar pehli baar stock market mein paisa lagane ko betaab tha.',
      capHi: '1991 के सुधारों से बाज़ार में नया जोश',
      capHg: '1991 Reforms Ignited Investor Frenzy',
      cue: 'Mumbai skyline rising at golden dawn above coastal financial district',
      shot: 'establishing_wide',
      motion: 'drift_up',
      trans: 'fade',
    },
    {
      label: 'Replacement Cost Theory Fuels Mania',
      role: 'mystery',
      dur: 27,
      hi: 'जब बैंकिंग प्रणाली के हज़ारों करोड़ रुपये एसीसी सीमेंट और अपोलो टायर्स जैसे शेयरों में लगे, तो कीमतें दो सौ रुपये से बढ़कर दस हजार के पार निकल गईं। ऊँचे दामों को सही ठहराने के लिए रिप्लेसमेंट कॉस्ट थ्योरी जैसी नई दलीलें दी जाने लगीं।',
      hg: 'Jab banking system ke hazaron crore rupaye ACC Cement jaise shares mein lage, toh prices 200 rupaye se badhkar 10,000 ke paar nikal gayi. High prices ko justify karne ke liye Replacement Cost Theory jaisi nayi daleelein di jaane lagi.',
      capHi: 'दो सौ का शेयर दस हज़ार के पार पहुँचा',
      capHg: 'Stocks Surged 50x Beyond Fundamentals',
      cue: 'Glass boardroom overlooking stock ticker screens flashing steep green climbs',
      shot: 'hero_portrait',
      motion: 'zoom_in_punch',
      trans: 'smoothleft',
    },
    {
      label: 'Public Sector Surplus Enters Market',
      role: 'setup',
      dur: 25,
      hi: 'कई सार्वजनिक क्षेत्र की कंपनियों ने भी अपने खाली पड़े खज़ाने को अधिक ब्याज पाने के लिए पोर्टफोलियो मैनेजमेंट स्कीमों में लगा दिया। बिना पारदर्शी ऑडिट के यह पैसा फिर उन्हीं ब्रोकरों के पास लौटा और तेजी की आग में घी डालता गया।',
      hg: 'Kai public sector companies ne bhi apne idle cash ko zyada return ke liye Portfolio Management Schemes mein laga diya. Bina transparent audit ke yeh paisa phir unhi brokers ke paas lauta aur rally ki aag mein ghee daalta gaya.',
      capHi: 'सरकारी कंपनियों की नक़दी भी बाज़ार में लगी',
      capHg: 'PSU Surplus Funds Joined The Rally',
      cue: 'Stacked archive ledgers beside gleaming steel vault corridors',
      shot: 'establishing_wide',
      motion: 'pull_out_reveal',
      trans: 'dissolve',
    },
    {
      label: 'Sovereign Warning Signs Ignored',
      role: 'mystery',
      dur: 24,
      hi: 'सरकारी बॉन्ड के बाज़ार में एक साधारण दिन के मुकाबले दस गुना अधिक लेन-देन दिखने लगा था। लेकिन रिज़र्व बैंक की सालाना जाँच आने तक हर कोई इस बात से अनजान बना रहा कि एक ही बॉन्ड के बदले कई अलग-अलग बैंकों में रसीदें घूम रही हैं।',
      hg: 'Government bond market mein normal din ke mukable 10x zyada trading dikhne lagi thi. Par RBI ki annual inspection aane tak har koi anjaan bana raha ki ek hi bond ke badle kai alag banks mein receipts ghoom rahi hain.',
      capHi: 'एक ही बॉन्ड पर कई रसीदें घूम रही थीं',
      capHg: 'Multiple Receipts On Single Bonds',
      cue: 'Dimly lit financial archive hallway with stacked red inspection folders',
      shot: 'dramatic_closeup',
      motion: 'slow_push',
      trans: 'fade',
    },
    {
      label: 'SBI Ledger Reconciliation Discovery',
      role: 'twist',
      dur: 27,
      hi: 'तभी अप्रैल उन्नीस सौ बानवे में स्टेट बैंक ऑफ इंडिया के आंतरिक खाते में छह सौ बाईस करोड़ रुपये का फ़र्क पकड़ा गया। जब पत्रकार सुचेता दलाल ने टाइम्स ऑफ इंडिया में इस रहस्य को उजागर किया, तो पूरे बैंकिंग तंत्र में भूचाल आ गया।',
      hg: 'Tabhi April 1992 mein State Bank of India ke internal accounts mein 622 crore rupaye ka difference pakda gaya. Jab journalist Sucheta Dalal ne Times of India mein is raaz ko expose kiya, toh poore banking system mein bhookamp aa gaya.',
      capHi: 'एसबीआई खाते में 622 करोड़ का फ़र्क मिला',
      capHg: 'SBI Ledger Gap Triggered Exposure',
      cue: 'Midnight newsroom press desk beside glowing archive newspaper headline mockup',
      shot: 'divine_reveal',
      motion: 'zoom_in_punch',
      trans: 'wipeleft',
    },
    {
      label: 'Liquidity Suddenly Freezes Overnight',
      role: 'twist',
      dur: 26,
      hi: 'खबर छपते ही बैंकों ने ब्रोकरों से पंद्रह दिन का उधार तुरंत वापस माँगना शुरू कर दिया। लेकिन सारा पैसा तो ऊँचे दाम के शेयरों में फँसा था — और जब एक साथ करोड़ों के शेयर बिकवाली पर आए, तो बाज़ार में खरीदार ही गायब हो गए।',
      hg: 'Khabar chhapte hi banks ne brokers se 15 din ka udhar turant wapas maangna shuru kar diya. Par saara paisa high-price shares mein phansa tha — aur jab ek saath croreon ke shares bikne aaye, toh market mein buyers hi gayab ho gaye.',
      capHi: 'उधार वापस माँगते ही बाज़ार में खरीदार गायब',
      capHg: 'Liquidity Froze As Banks Demanded Cash',
      cue: 'Chaotic trading floor bathed in crimson crisis light with falling quotes',
      shot: 'dramatic_closeup',
      motion: 'pan_right',
      trans: 'dissolve',
    },
    {
      label: 'Sensex Plunges Over 45 Percent',
      role: 'reveal',
      dur: 27,
      hi: 'कुछ ही महीनों में सेंसेक्स चार हजार चार सौ सिक्सटी सेवन के शिखर से गिरकर लगभग दो हजार पाँच सौ के नीचे आ गया। जिन छोटे निवेशकों ने घर के गहने बेचकर या उधार लेकर शेयर खरीदे थे, उनकी आधी जीवन भर की बचत धुएँ में उड़ गई।',
      hg: 'Kuch hi mahino mein Sensex 4,467 ke peak se girkar lagbhag 2,500 ke neeche aa gaya. Jin chhote investors ne ghar ke gehne bechkar ya udhar lekar shares khareede the, unki aadhi life savings dhuen mein ud gayi.',
      capHi: 'सेंसेक्स 4,467 से गिरकर 2,500 पर आया',
      capHg: 'Sensex Crashed Over 45 Percent',
      cue: 'Descending red market chart glowing across dark glass exchange atrium',
      shot: 'establishing_wide',
      motion: 'pull_out_reveal',
      trans: 'fade',
    },
    {
      label: 'Janakiraman Committee Audit Findings',
      role: 'reveal',
      dur: 26,
      hi: 'रिज़र्व बैंक द्वारा गठित जानकीरमन समिति की रिपोर्ट ने खुलासा किया कि इस घोटाले का कुल आकार चार हजार करोड़ रुपये से अधिक था। कई छोटे बैंक जैसे बैंक ऑफ कराड दिवालिया हो गए और बड़े विदेशी व सरकारी बैंकों पर भारी जुर्माना लगा।',
      hg: 'RBI dwara banayi gayi Janakiraman Committee report ne khulasa kiya ki is scam ka total size 4,000 crore rupaye se zyada tha. Kai chhote banks jaise Bank of Karad band ho gaye aur bade banks par heavy penalties lagi.',
      capHi: 'जानकीरमन समिति ने 4,000 करोड़ उजागर किए',
      capHg: 'Janakiraman Audit: ₹4,000 Cr Scandal',
      cue: 'Official central bank report dossier stamped on marble courtroom bench',
      shot: 'artifact_detail',
      motion: 'slow_push',
      trans: 'smoothleft',
    },
    {
      label: 'SEBI Gets Statutory Enforcement Power',
      role: 'reveal',
      dur: 25,
      hi: 'इस झटके ने भारत के पूँजी बाज़ार को हमेशा के लिए बदल दिया। सेबी को तुरंत वैधानिक अधिकार दिए गए, काग़ज़ी शेयर सर्टिफिकेट खत्म करके इलेक्ट्रॉनिक डीमैट खाते लाए गए, और नेशनल स्टॉक एक्सचेंज की पारदर्शी स्क्रीन ट्रेडिंग शुरू हुई।',
      hg: 'Is jhatke ne Bharat ke capital market ko hamesha ke liye badal diya. SEBI ko turant legal powers mili, paper share certificates khatam karke electronic Demat accounts aaye, aur NSE ki transparent screen trading shuru hui.',
      capHi: 'सेबी को शक्ति और डीमैट युग की शुरुआत',
      capHg: 'Birth Of SEBI Powers & Demat Era',
      cue: 'Modern glowing Mumbai financial tower lit in confident emerald and gold twilight',
      shot: 'divine_reveal',
      motion: 'drift_up',
      trans: 'dissolve',
    },
    {
      label: 'Electronic Clearing Replaces Paper BRs',
      role: 'cta',
      dur: 25,
      hi: 'सरकारी बॉन्ड के लेन-देन के लिए रिज़र्व बैंक ने इलेक्ट्रॉनिक सब्सिडियरी जनरल लेजर प्रणाली लागू की, जिससे कोई भी दोहरा या नक़ली बॉन्ड रसीद जारी न कर सके। पारदर्शी निपटान चक्र ने भारत को दुनिया के सबसे सुरक्षित सेटलमेंट बाज़ारों में खड़ा किया।',
      hg: 'Government bonds ke liye RBI ne electronic Subsidiary General Ledger system laagu kiya, taaki koi bhi fake ya duplicate bond receipt na bana sake. Transparent settlement cycles ne Bharat ko duniya ke sabse safe markets mein khada kiya.',
      capHi: 'नक़ली रसीदों पर डिजिटल लेजर से ताला लगा',
      capHg: 'Digital SGL Stopped Duplicate Receipts',
      cue: 'Clean architectural central bank pillars illuminated by warm dawn light',
      shot: 'establishing_wide',
      motion: 'pan_left',
      trans: 'fade',
    },
    {
      label: 'Three Golden Lessons For Investors',
      role: 'cta',
      dur: 26,
      hi: 'हर निवेशक के लिए उन्नीस सौ बानवे का सबसे बड़ा सबक साफ़ है: जब भी बाज़ार में कोई चमत्कारी कहानी बिना कमाई के शेयरों को पचास गुना ऊपर ले जाए, तो रुककर पूछिए कि नक़दी कहाँ से आ रही है। उधार की तेज़ी हमेशा उतनी ही तेज़ी से ढहती है।',
      hg: 'Har investor ke liye 1992 ka sabse bada sabak saaf hai: jab bhi market mein koi story bina earnings ke shares ko 50x upar le jaaye, toh rukkar poochiye ki cash kahan se aa raha hai. Udhar ki rally hamesha utni hi tezi se girti hai.',
      capHi: 'उधार की तेज़ी हमेशा उतनी ही तेज़ी से गिरती है',
      capHg: 'Borrowed Rallies Always Unwind Fast',
      cue: 'Calm gold bullion scale balanced beside archival market chronicle',
      shot: 'hero_portrait',
      motion: 'slow_push',
      trans: 'fade',
    },
    {
      label: 'Foreign Banks & Call Money Loop',
      role: 'setup',
      dur: 25,
      hi: 'कई विदेशी और घरेलू निजी बैंकों के ट्रेज़री विभाग भी कम अवधि के कॉल मनी बाज़ार से सस्ता पैसा उठाकर पंद्रह दिन के बॉन्ड सौदों में लगाने लगे। काग़ज़ पर यह सुरक्षित इंटर-बैंक लेन-देन दिखता था, लेकिन असल में यही नक़दी ब्रोकरों के माध्यम से सट्टेबाजी को ईंधन दे रही थी।',
      hg: 'Kai videshi aur private banks ke treasury desks bhi call money market se sasta paisa uthakar 15-day bond deals mein lagane lage. Kagaz par yeh safe inter-bank deal dikhti thi, par asal mein yahi cash brokers ke zariye speculation ko fuel de raha tha.',
      capHi: 'इंटर-बैंक कॉल मनी से सट्टे को ईंधन मिला',
      capHg: 'Call Money Fueled Stock Speculation',
      cue: 'Glass corporate banking floor illuminated with evening trading monitors',
      shot: 'establishing_wide',
      motion: 'pan_left',
      trans: 'dissolve',
    },
    {
      label: 'Retail Euphoria Across Small Towns',
      role: 'mystery',
      dur: 25,
      hi: 'मुंबई से लेकर अहमदाबाद, दिल्ली और छोटे कस्बों तक हर अख़बार और नुक्कड़ पर शेयर बाज़ार की चर्चा होने लगी। आम लोगों ने फिक्स्ड डिपॉज़िट तोड़कर, घर के गहने गिरवी रखकर और रिश्तेदारों से उधार लेकर आईपीओ व ऊँचे दाम के शेयर खरीदने शुरू कर दिए।',
      hg: 'Mumbai se lekar Ahmedabad, Delhi aur chhote shehron tak har jagah stock market ki charcha hone lagi. Aam logon ne FD tod kar, gehne girvi rakhkar aur udhar lekar IPOs aur high-price shares khareedna shuru kar diya.',
      capHi: 'आम परिवारों ने बचत और गहने बाज़ार में लगाए',
      capHg: 'Retail Savings Flooded Peak Market',
      cue: 'Crowded Indian urban market street beside vintage stock quote blackboard',
      shot: 'establishing_wide',
      motion: 'slow_push',
      trans: 'fade',
    },
    {
      label: 'National Housing Bank & Bank Of Karad',
      role: 'twist',
      dur: 26,
      hi: 'जाँच आगे बढ़ी तो नेशनल हाउसिंग बैंक से लेकर बैंक ऑफ कराड और मेट्रोपॉलिटन कोऑपरेटिव बैंक तक के नाम सामने आए। छोटे बैंकों ने अपनी पूँजी से दस गुना अधिक की नक़ली रसीदें जारी कर दी थीं, जिन्हें चुकाने के लिए उनके पास एक भी असली सरकारी बॉन्ड नहीं था।',
      hg: 'Jaanch aage badhi toh National Housing Bank se lekar Bank of Karad aur Metropolitan Cooperative Bank tak ke naam saamne aaye. Chhote banks ne apni capital se 10x zyada fake receipts jaari ki thin, jinke peeche ek bhi asli bond nahi tha.',
      capHi: 'पूँजी से दस गुना नक़ली बैंक रसीदें जारी हुईं',
      capHg: 'Fake Receipts 10x Bigger Than Bank Capital',
      cue: 'Sealed archive bank vault doors stamped with regulatory audit seals',
      shot: 'artifact_detail',
      motion: 'zoom_in_punch',
      trans: 'smoothleft',
    },
    {
      label: 'BSE Settlement Freeze & Panic Selling',
      role: 'reveal',
      dur: 26,
      hi: 'बॉम्बे स्टॉक एक्सचेंज में निपटान चक्र रुक गए क्योंकि काग़ज़ी शेयर सर्टिफिकेट्स में दागी और बेदाग शेयरों की पहचान करना मुश्किल हो गया था। हफ़्तों तक बाज़ार बंद रहा और जब दोबारा खुला तो हर दिन लोअर सर्किट लगते चले गए।',
      hg: 'Bombay Stock Exchange mein settlement cycles ruk gaye kyunki paper share certificates mein tainted shares ki pehchan mushkil ho gayi. Hafton tak market band raha aur jab dobara khula toh har din lower circuits lagte chale gaye.',
      capHi: 'काग़ज़ी शेयर सर्टिफिकेट से सेटलमेंट अटका',
      capHg: 'Paper Shares Froze BSE Settlement',
      cue: 'Empty Dalal Street trading gallery bathed in dramatic dark amber shadow',
      shot: 'dramatic_closeup',
      motion: 'pull_out_reveal',
      trans: 'dissolve',
    },
    {
      label: 'Joint Parliamentary Committee Reforms',
      role: 'reveal',
      dur: 25,
      hi: 'संसद की संयुक्त संसदीय समिति ने महीनों की गवाही के बाद स्पष्ट कहा कि यह केवल एक व्यक्ति की चालाकी नहीं बल्कि बैंकिंग, नियामक और आंतरिक ऑडिट व्यवस्था की सामूहिक विफलता थी। इसी रिपोर्ट ने आधुनिक भारतीय नियामक ढाँचे की नींव रखी।',
      hg: 'Parliament ki Joint Parliamentary Committee ne mahino ki hearing ke baad saaf kaha ki yeh sirf ek insaan ki chaalaki nahi balki banking, regulator aur internal audit system ki failure thi. Isi report ne modern Indian regulatory system ki neev rakhi.',
      capHi: 'संसदीय जाँच ने पूरे बैंकिंग तंत्र को सुधारा',
      capHg: 'Parliamentary Audit Transformed Rules',
      cue: 'Grand stone legislative archive steps illuminated by crisp morning sun',
      shot: 'divine_reveal',
      motion: 'drift_up',
      trans: 'fade',
    },
    {
      label: 'Subscribe For Factual Financial History',
      role: 'cta',
      dur: 22,
      hi: 'इतिहास के इन आर्थिक संकटों का अध्ययन हमें अगली लहर में भावनात्मक जाल से बचाता है। ऐसे ही शोधपरक और तथ्यात्मक बिज़नेस व मार्केट डॉक्यूमेंट्री के लिए Financial Documentary Studio को सब्सक्राइब करें और घंटी दबाना न भूलें।',
      hg: 'Itihas ke in economic crises ki study humein agli wave mein emotional trap se bachati hai. Aise hi well-researched business aur market documentaries ke liye Financial Documentary Studio ko subscribe zaroor karein.',
      capHi: 'सब्सक्राइब करें Financial Documentary Studio',
      capHg: 'Subscribe karein Financial Documentary Studio',
      cue: 'Wide Mumbai skyline silhouette transitioning into golden studio seal',
      shot: 'establishing_wide',
      motion: 'pull_out_reveal',
      trans: 'fade',
    },
  ];

  const assetPairs: Array<[string, string]> = [
    ['fin_builtin_mumbai_skyline', 'fin_builtin_market_crash'],
    ['fin_builtin_currency_archive', 'fin_builtin_gold_vault'],
    ['fin_builtin_currency_archive', 'fin_builtin_exec_boardroom'],
    ['fin_builtin_exec_boardroom', 'fin_builtin_mumbai_skyline'],
    ['fin_builtin_gold_vault', 'fin_builtin_currency_archive'],
    ['fin_builtin_mumbai_skyline', 'fin_builtin_modern_tower'],
    ['fin_builtin_modern_tower', 'fin_builtin_market_crash'],
    ['fin_builtin_exec_boardroom', 'fin_builtin_gold_vault'],
    ['fin_builtin_currency_archive', 'fin_builtin_market_crash'],
    ['fin_builtin_market_crash', 'fin_builtin_mumbai_skyline'],
    ['fin_builtin_market_crash', 'fin_builtin_exec_boardroom'],
    ['fin_builtin_market_crash', 'fin_builtin_currency_archive'],
    ['fin_builtin_currency_archive', 'fin_builtin_gold_vault'],
    ['fin_builtin_mumbai_skyline', 'fin_builtin_modern_tower'],
    ['fin_builtin_gold_vault', 'fin_builtin_currency_archive'],
    ['fin_builtin_gold_vault', 'fin_builtin_mumbai_skyline'],
    ['fin_builtin_mumbai_skyline', 'fin_builtin_modern_tower'],
  ];

  let cursor = 0;
  const scenes: MBSceneBeat[] = actScenes.map((s, idx) => {
    const start = cursor;
    const end = cursor + s.dur;
    cursor = end;
    const [shotA, shotB] = assetPairs[idx % assetPairs.length];
    return {
      sceneIndex: idx + 1,
      label: s.label,
      role: s.role,
      hookShift: s.role === 'twist' || idx === 1,
      durationSec: s.dur,
      timestampRange: formatTimestampRange(start, end),
      narrationLine: s.hi,
      narrationDevanagari: s.hi,
      narrationHinglish: s.hg,
      onScreenCaption: s.capHi,
      onScreenCaptionHinglish: s.capHg,
      captionHighlightWords: extractAutoHighlights(s.capHi),
      visualCue: s.cue,
      characters: ['indian_market', 'central_bank', 'market_crash'],
      shotType: s.shot,
      cameraMotion: s.motion,
      transition: s.trans,
      moodTheme: 'dalal_indigo',
      cropPreset: VALID_CROPS[idx % VALID_CROPS.length],
      imageAssetKey: shotA,
      secondaryImageAssetKey: shotB,
      secondaryCropPreset: VALID_CROPS[(idx + 2) % VALID_CROPS.length],
      imagePrompt: s.cue,
    };
  });

  const title = '1992 Dalal Street Crisis: बैंक रिसीट के काग़ज़ ने 4,000 करोड़ का तूफ़ान कैसे खड़ा किया?';
  const titleHinglish = '1992 Dalal Street Crisis: Bank Receipt loophole ne ₹4,000 Crore ka storm kaise khada kiya?';
  const summary =
    'A factual Hindi & Hinglish documentary examining Ready Forward bond deals, unbacked Bank Receipts (BRs), the 1992 Sensex crash, Janakiraman Committee findings, and SEBI/Demat reforms.';
  const ctaHi = 'ऐसे ही तथ्यात्मक आर्थिक और बिज़नेस डॉक्यूमेंट्री के लिए Financial Documentary Studio को सब्सक्राइब करें।';
  const ctaHg = 'Aise hi factual financial documentaries ke liye Financial Documentary Studio ko subscribe karein.';

  const hooks: MBHookOption[] = [
    {
      index: 0,
      mood: 'strange',
      label: 'Bank Receipt Paper Cold Open',
      spokenLine: actScenes[0].hi,
      spokenDevanagari: actScenes[0].hi,
      spokenHinglish: actScenes[0].hg,
      onScreenText: 'एक काग़ज़ ने बाज़ार हिलाया',
      onScreenTextHinglish: '1992: ONE SLIP SHOOK DALAL STREET',
      highlightWords: ['1992', 'सेंसेक्स', 'दलाल'],
    },
    {
      index: 1,
      mood: 'twist',
      label: 'SBI 622 Crore Audit Twist',
      spokenLine:
        'अप्रैल उन्नीस सौ बानवे में एक सरकारी बैंक के रजिस्टर में छह सौ बाईस करोड़ रुपये का फ़र्क पकड़ा गया — और दो महीने में भारत का पूरा शेयर बाज़ार आधा रह गया।',
      spokenDevanagari:
        'अप्रैल उन्नीस सौ बानवे में एक सरकारी बैंक के रजिस्टर में छह सौ बाईस करोड़ रुपये का फ़र्क पकड़ा गया — और दो महीने में भारत का पूरा शेयर बाज़ार आधा रह गया।',
      spokenHinglish:
        'April 1992 mein ek sarkari bank ke register mein 622 crore ka difference pakda gaya — aur 2 mahine mein India ka poora stock market aadha reh gaya.',
      onScreenText: '622 करोड़ का गुमशुदा लेजर',
      onScreenTextHinglish: 'THE ₹622 CR LEDGER GAP',
      highlightWords: ['622', 'करोड़', 'बाज़ार'],
    },
  ];

  const seo = buildMultiPlatformSeoPack({
    title,
    summary,
    epic: 'india',
    pillar: 'market_crashes',
    sourceType: 'public_filing',
    sourceRef: 'RBI Janakiraman Committee Report & Joint Parliamentary Committee Findings (1992-1993)',
    characters: ['indian_market', 'central_bank', 'market_crash'],
    hookLine: hooks[0].spokenLine,
    ctaLoopLine: ctaHi,
  });

  return {
    title,
    titleHinglish,
    epic: 'india',
    pillar: 'market_crashes',
    sourceType: 'public_filing',
    sourceRef: 'RBI Janakiraman Committee Report & Joint Parliamentary Committee Findings (1992-1993)',
    language: 'hi',
    artStyle: 'cinematic_documentary',
    durationSec: 480,
    targetMinutes: 8,
    yearTag: '1992',
    aspectRatio: '16:9',
    hookMood: 'strange',
    selectedHookIndex: 0,
    themeId: 'dalal_indigo',
    characters: ['indian_market', 'central_bank', 'market_crash'],
    hooks,
    ctaLoopLine: ctaHi,
    ctaLoopLineHinglish: ctaHg,
    conceptBreakdownHi:
      'बैंक रिसीट (BR): बॉन्ड सौदों के बीच जारी अस्थायी रसीद। बिना असली सरकारी प्रतिभूति के रसीद जारी होने से उधार का पैसा शेयर बाज़ार में चला गया।',
    conceptBreakdownHinglish:
      'Bank Receipt (BR): Bond deals ke beech jaari temporary receipt. Bina asli government security ke blank receipts jaari hone se bank cash stock market mein gaya.',
    realFacts: [
      'In April 1992, the State Bank of India uncovered a ₹622 crore reconciliation discrepancy in government securities transactions.',
      'The RBI Janakiraman Committee documented irregularities exceeding ₹4,000 crore across Bank Receipts and Ready Forward deals.',
      'Following the crisis, SEBI gained statutory powers, NSE launched electronic trading, and India adopted Demat settlement.',
    ],
    thumbnailConcept: {
      visualScene: 'Vintage Mumbai financial skyline beside glowing 1992 ledger paper and crimson market drop chart',
      headlineHi: '1992 में बाज़ार आधा क्यों हुआ?',
      headlineHinglish: '1992: ₹4,000 CR BANK RECEIPT CRISIS',
      emotionCue: 'strange',
      colorScheme: 'Deep indigo slate background, bullion gold headline, crimson crisis accent',
    },
    seoTitle: seo.seoTitle,
    seoTitleHinglish: `${titleHinglish} | Financial Documentary Studio`,
    seoDescription: seo.seoDescription,
    seoDescriptionHinglish: `${summary}\n\n${ctaHg}`,
    hashtags: seo.hashtags,
    youtubeTags: seo.youtubeTags,
    socialSeo: seo.socialSeo,
    scenes,
    generator: 'curated_vault',
  };
}

export function buildDemoJsonPackage(): string {
  const story1 = buildJsonBlueprintPayload(build10MinDemoBlueprint(), 'edge_neural_madhur', 'lehman_2008_story_1');
  const story2 = buildJsonBlueprintPayload(buildSecondDemoBlueprint(), 'edge_neural_madhur', 'dalal_street_1992_story_2');
  const bundle = {
    schemaVersion: '1.0',
    studio: 'Financial Documentary Studio',
    note: 'Add as many story objects inside the "stories" array as needed (1, 10, or 100 stories). Each story has documentary metadata, hooks, and scenes.',
    stories: [story1, story2],
  };
  return `${JSON.stringify(bundle, null, 2)}\n`;
}

export function buildDemoUnifiedCsv(): string {
  return exportBlueprintToCsv(build10MinDemoBlueprint(), 'lehman_2008_demo_10min', 'edge_neural_madhur');
}

export function buildDemoHooksCsv(): string {
  const headers = [
    'hook_mood',
    'epic',
    'label',
    'spoken_hi',
    'spoken_hg',
    'on_screen_text',
    'on_screen_text_hinglish',
    'highlight_words',
  ];
  const rows: Array<Record<string, unknown>> = [
    {
      hook_mood: 'question',
      epic: 'empires',
      label: 'Invisible Compounding Question',
      spoken_hi: 'आख़िर हर सौ में से नब्बे व्यवसायों के बंद होने के बाद भी कुछ परिवार तीन पीढ़ियों तक अपनी दौलत कैसे बचा लेते हैं?',
      spoken_hg: 'Aakhir har 100 mein se 90 businesses band hone ke baad bhi kuch families 3 generations tak apni wealth kaise bacha leti hain?',
      on_screen_text: '3 पीढ़ियों तक दौलत कैसे टिकती है?',
      on_screen_text_hinglish: '3 GENERATIONS WEALTH SECRET',
      highlight_words: 'तीन | पीढ़ियों | दौलत',
    },
    {
      hook_mood: 'twist',
      epic: 'crises',
      label: 'Quiet Balance Sheet Twist',
      spoken_hi: 'बड़ी कंपनियाँ अख़बार की सुर्ख़ियों में नहीं, बल्कि अपनी बैलेंस शीट के फ़ुटनोट में छिपे छोटे क़र्ज़ से टूटती हैं।',
      spoken_hg: 'Badi companies newspaper headlines mein nahi, balki apni balance sheet ke footnotes mein chhipe chhote debt se tootti hain.',
      on_screen_text: 'असली ख़तरा फ़ुटनोट में छिपा था',
      on_screen_text_hinglish: 'HIDDEN IN THE FOOTNOTES',
      highlight_words: 'बैलेंस | शीट | क़र्ज़',
    },
    {
      hook_mood: 'emotional',
      epic: 'india',
      label: 'Middle Class Savings Hook',
      spoken_hi: 'भारत में लाखों परिवार पूरी ज़िंदगी मेहनत से बचत करते हैं — फिर भी महंगाई चुपचाप उनकी आधी क्रय शक्ति क्यों खा जाती है?',
      spoken_hg: 'Bharat mein lakhon parivar poori zindagi mehnat se savings karte hain — phir bhi inflation chupchap unki aadhi purchasing power kyun kha jaata hai?',
      on_screen_text: 'बचत के बावजूद पैसा कम क्यों पड़ता है?',
      on_screen_text_hinglish: 'SAVINGS VS SILENT INFLATION',
      highlight_words: 'महंगाई | बचत | शक्ति',
    },
    {
      hook_mood: 'strange',
      epic: 'crises',
      label: '1971 Currency Turning Point',
      spoken_hi: '15 अगस्त 1971 की एक शाम दुनिया की हर काग़ज़ी मुद्रा का सोने से नाता हमेशा के लिए तोड़ दिया गया — और आधुनिक महंगाई का दौर वहीं से शुरू हुआ।',
      spoken_hg: '15 August 1971 ki ek shaam duniya ki har paper currency ka gold se rishta hamesha ke liye tod diya gaya — aur modern inflation wahin se shuru hui.',
      on_screen_text: '1971: जब सोना और पैसा अलग हुए',
      on_screen_text_hinglish: '1971: END OF GOLD STANDARD',
      highlight_words: '1971 | सोने | मुद्रा',
    },
    {
      hook_mood: 'enthusiastic',
      epic: 'india',
      label: 'Boring Business Moat',
      spoken_hi: 'चमकदार स्टार्टअप नहीं, बल्कि एक सादी भारतीय कंपनी ने बिना शोर मचाए चालीस साल में अपने निवेशकों के पैसे सौ गुना से अधिक बढ़ा दिए।',
      spoken_hg: 'Flashy startup nahi, balki ek simple Indian company ne bina shor machaye 40 saal mein apne investors ka paisa 100x se zyada badha diya.',
      on_screen_text: 'शांत व्यवसाय का 100x रहस्य',
      on_screen_text_hinglish: 'THE SILENT 100X MOAT',
      highlight_words: 'चालीस | सौ | गुना',
    },
    {
      hook_mood: 'connection',
      epic: 'empires',
      label: 'History Rhymes Connection',
      spoken_hi: '1720 का साउथ सी बबल हो या 2000 का डॉट-कॉम क्रैश — हर सदी में तकनीक बदलती है, लेकिन इंसान का लालच बिलकुल एक जैसा रहता है।',
      spoken_hg: '1720 ka South Sea Bubble ho ya 2000 ka Dot-Com Crash — har sadi mein technology badalti hai, par insaan ka greed bilkul ek jaisa rehta hai.',
      on_screen_text: '300 साल बाद भी वही लालच',
      on_screen_text_hinglish: '300 YEARS, SAME HUMAN GREED',
      highlight_words: '1720 | 2000 | लालच',
    },
  ];
  return serializeCsvRecords(headers, rows);
}
