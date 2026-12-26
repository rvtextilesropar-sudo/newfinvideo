import { GoogleGenAI } from '@google/genai';
import {
  MB_CHARACTER_BIBLE,
  MB_HOOK_MOOD_META,
  MB_PILLAR_LABELS,
  buildMultiPlatformSeoPack,
  extractCharactersFromText,
  normalizeCharacterId,
  pickThemeForEpicAndMood,
  roundDurationBucket,
  type MBCameraMotion,
  type MBCropPreset,
  type MBDurationSec,
  type MBEpic,
  type MBHookMood,
  type MBMoodThemeId,
  type MBPillar,
  type MBSceneBeat,
  type MBScriptBlueprint,
  type MBShotType,
  type MBSourceType,
  type MBTransition,
} from '../../shared/mbRahasyaTypes';

const GEMINI_MODEL = 'gemini-helium';

export interface GenerateFinancialScriptRequest {
  topic: string;
  epic: MBEpic;
  pillar: MBPillar;
  hookMood: MBHookMood;
  durationSec: MBDurationSec;
  targetMinutes?: number;
  themeId?: MBMoodThemeId;
  characters?: string[];
  sourceHint?: string;
}

export interface ExpandDocumentaryRequest {
  title: string;
  titleHinglish?: string;
  summary?: string;
  epic: MBEpic;
  pillar: MBPillar;
  sourceRef: string;
  targetMinutes: number;
  language: 'hi' | 'hinglish';
  conceptBreakdown?: string;
  realFacts?: string[];
  scenes: Array<{
    label: string;
    timestampRange?: string;
    outline: string;
  }>;
}

export interface ExpandedDocumentaryResult {
  title: string;
  language: 'hi' | 'hinglish';
  targetMinutes: number;
  estimatedWordCount: number;
  fullNarrationScript: string;
  chapters: Array<{
    chapterNumber: number;
    heading: string;
    timestampRange: string;
    narration: string;
    visualCue: string;
  }>;
}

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

const VALID_TRANSITIONS: MBTransition[] = [
  'fade',
  'fadeblack',
  'dissolve',
  'wipeleft',
  'smoothleft',
];

const VALID_SOURCE_TYPES: MBSourceType[] = [
  'public_filing',
  'central_bank_record',
  'historical_archive',
  'investigative_report',
];

export function isGeminiConfigured(): boolean {
  return Boolean((process.env.GEMINI_API_KEY || '').trim());
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Browse any of the 5 curated financial documentaries in the Story Vault for instant use.'
    );
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function buildFinanceSystemInstruction(): string {
  const domainList = MB_CHARACTER_BIBLE.map((c) => `${c.id} (${c.name})`).join(', ');
  return [
    'You are an award-winning investigative financial documentary writer and storyteller for "Financial Documentary Studio".',
    'STRICT ACCURACY RULE: Use ONLY real, verifiable people, companies, filings, dates, and historical events. NEVER invent fake quotes, fabricated statistics, or fictional events. When an exact figure varies across reports, use conservative approximate phrasing (e.g., "lagbhag" / "लगभग").',
    'LANGUAGE QUALITY: Provide BOTH natural, crisp spoken Hindi in Devanagari script AND natural Indian Hinglish in Roman script (never stiff textbook translation, never mixed Cyrillic or stray characters).',
    'Storytelling quality: curiosity-building cold open hook, emotional tension, unexpected turns supported by facts, plain-language explanation of complex financial concepts, strong narrative arc, memorable ending.',
    `Assign domain subject IDs strictly from: ${domainList}.`,
    'Keep thumbnail visual prompts in English describing cinematic realistic editorial documentary photography with deep contrast and clean framing.',
  ].join('\n');
}

export async function generateFinancialDocumentaryWithGemini(
  req: GenerateFinancialScriptRequest
): Promise<MBScriptBlueprint> {
  const ai = getGeminiClient();
  const targetMinutes = Math.max(5, Math.min(20, Math.round(req.targetMinutes || 10)));
  const targetWords = targetMinutes * 135;
  const actCount = targetMinutes <= 8 ? 8 : targetMinutes <= 12 ? 10 : 12;
  const themeId = req.themeId || pickThemeForEpicAndMood(req.epic, req.hookMood);
  const detectedSubjects = Array.from(
    new Set([
      ...(req.characters || []).map((c) => normalizeCharacterId(c) || c.trim().toLowerCase()).filter(Boolean),
      ...extractCharactersFromText(req.topic),
    ])
  );
  const hookMeta = MB_HOOK_MOOD_META[req.hookMood];

  const prompt = [
    `Create a full-length, narration-ready ${targetMinutes}-minute YouTube financial documentary blueprint (approximately ${targetWords} spoken words total) for Financial Documentary Studio.`,
    `Topic: "${req.topic}"`,
    `Series: ${req.epic}`,
    `Category: ${MB_PILLAR_LABELS[req.pillar]}`,
    `Primary Hook Angle: ${hookMeta.label} (${hookMeta.hint})`,
    detectedSubjects.length > 0 ? `Domain tags: ${detectedSubjects.join(', ')}` : '',
    req.sourceHint ? `Preferred real source: ${req.sourceHint}` : '',
    'Deliver:',
    '- Title in both natural Devanagari Hindi (title) and Roman Hinglish (titleHinglish).',
    '- Real verifiable sourceRef and sourceType.',
    '- 2–3 verified factual anchors in realFacts (concise, accurate English sentences).',
    '- Plain-language explanation of the core financial concept (conceptBreakdownHi + conceptBreakdownHinglish).',
    '- Thumbnail concept (headlineHi, headlineHinglish, visualScene, colorScheme).',
    '- 3 alternative opening hooks (spokenDevanagari + spokenHinglish + onScreenText + onScreenTextHinglish).',
    `- ${actCount} rich, continuous documentary acts covering Cold Open Hook, Origin & Background, How The Money Worked, Turning Points, Fallout & Revelation, and Lasting Lesson & Outro with timestampRange spanning 00:00 to ${String(targetMinutes).padStart(2, '0')}:00.`,
    `- Write full spoken paragraphs (~${Math.round(targetWords / actCount)} words per act) in both natural Devanagari Hindi and Roman Hinglish so the video actually runs ~${targetMinutes} minutes when voiced, plus a clean visualCue for each act.`,
  ]
    .filter(Boolean)
    .join('\n');

  const responseSchema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      titleHinglish: { type: 'string' },
      yearTag: { type: 'string' },
      sourceType: { type: 'string', enum: VALID_SOURCE_TYPES },
      sourceRef: { type: 'string' },
      summary: { type: 'string' },
      conceptBreakdownHi: { type: 'string' },
      conceptBreakdownHinglish: { type: 'string' },
      realFacts: { type: 'array', items: { type: 'string' } },
      thumbnailConcept: {
        type: 'object',
        properties: {
          headlineHi: { type: 'string' },
          headlineHinglish: { type: 'string' },
          visualScene: { type: 'string' },
          colorScheme: { type: 'string' },
        },
        required: ['headlineHi', 'headlineHinglish', 'visualScene', 'colorScheme'],
      },
      hooks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            mood: { type: 'string', enum: ['emotional', 'enthusiastic', 'strange', 'question', 'twist', 'connection'] },
            label: { type: 'string' },
            spokenDevanagari: { type: 'string' },
            spokenHinglish: { type: 'string' },
            onScreenText: { type: 'string' },
            onScreenTextHinglish: { type: 'string' },
            highlightWords: { type: 'array', items: { type: 'string' } },
          },
          required: ['mood', 'label', 'spokenDevanagari', 'spokenHinglish', 'onScreenText', 'onScreenTextHinglish', 'highlightWords'],
        },
      },
      scenes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            label: { type: 'string' },
            role: { type: 'string', enum: ['hook', 'setup', 'mystery', 'twist', 'reveal', 'cta'] },
            timestampRange: { type: 'string' },
            durationSec: { type: 'number' },
            narrationDevanagari: { type: 'string' },
            narrationHinglish: { type: 'string' },
            onScreenCaption: { type: 'string' },
            onScreenCaptionHinglish: { type: 'string' },
            captionHighlightWords: { type: 'array', items: { type: 'string' } },
            visualCue: { type: 'string' },
            characters: { type: 'array', items: { type: 'string' } },
            shotType: { type: 'string', enum: VALID_SHOT_TYPES },
            cameraMotion: { type: 'string', enum: VALID_MOTIONS },
            transition: { type: 'string', enum: VALID_TRANSITIONS },
          },
          required: [
            'label', 'role', 'timestampRange', 'durationSec',
            'narrationDevanagari', 'narrationHinglish',
            'onScreenCaption', 'onScreenCaptionHinglish',
            'captionHighlightWords', 'visualCue', 'characters',
            'shotType', 'cameraMotion', 'transition',
          ],
        },
      },
    },
    required: [
      'title', 'titleHinglish', 'yearTag', 'sourceType', 'sourceRef', 'summary',
      'conceptBreakdownHi', 'conceptBreakdownHinglish', 'realFacts',
      'thumbnailConcept', 'hooks', 'scenes',
    ],
  };

  let interaction;
  try {
    interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      system_instruction: buildFinanceSystemInstruction(),
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: responseSchema,
      },
      store: false,
    });
  } catch (err) {
    const wrapped = new Error(`Gemini documentary generation failed: ${err instanceof Error ? err.message : String(err)}`);
    (wrapped as Error & { statusCode?: number }).statusCode = 502;
    throw wrapped;
  }

  const rawText = interaction.output_text;
  if (!rawText || !rawText.trim()) {
    const err = new Error('Gemini returned an empty response. Please retry.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  const parsed = JSON.parse(rawText) as Record<string, any>;
  const safeSourceType: MBSourceType = VALID_SOURCE_TYPES.includes(parsed.sourceType)
    ? parsed.sourceType
    : 'historical_archive';

  const subjects = detectedSubjects.length > 0 ? detectedSubjects : ['wall_street', 'archive_history'];
  const durationSec = roundDurationBucket(targetMinutes * 60);

  const hooks = (Array.isArray(parsed.hooks) ? parsed.hooks : []).slice(0, 3).map((h: any, i: number) => ({
    index: i,
    mood: (['emotional', 'enthusiastic', 'strange', 'question', 'twist', 'connection'].includes(h.mood) ? h.mood : req.hookMood) as MBHookMood,
    label: String(h.label || `Hook ${i + 1}`),
    spokenLine: String(h.spokenDevanagari || '').trim(),
    spokenDevanagari: String(h.spokenDevanagari || '').trim(),
    spokenHinglish: String(h.spokenHinglish || '').trim(),
    onScreenText: String(h.onScreenText || '').trim(),
    onScreenTextHinglish: String(h.onScreenTextHinglish || '').trim(),
    highlightWords: Array.isArray(h.highlightWords) ? h.highlightWords.slice(0, 3).map(String) : [],
  }));

  const rawScenesArr = Array.isArray(parsed.scenes) ? parsed.scenes.slice(0, 24) : [];
  const scenes: MBSceneBeat[] = rawScenesArr.map((s: any, idx: number) => ({
    sceneIndex: idx + 1,
    label: String(s.label || `Act ${idx + 1}`),
    role: (['hook', 'setup', 'mystery', 'twist', 'reveal', 'cta'].includes(s.role) ? s.role : 'setup') as MBSceneBeat['role'],
    hookShift: idx === 1 || idx === Math.floor(rawScenesArr.length / 2),
    durationSec: Math.max(25, Math.round(Number(s.durationSec) || Math.round(durationSec / Math.max(1, rawScenesArr.length)))),
    timestampRange: String(s.timestampRange || ''),
    narrationLine: String(s.narrationDevanagari || '').trim(),
    narrationDevanagari: String(s.narrationDevanagari || '').trim(),
    narrationHinglish: String(s.narrationHinglish || '').trim(),
    onScreenCaption: String(s.onScreenCaption || '').trim(),
    onScreenCaptionHinglish: String(s.onScreenCaptionHinglish || '').trim(),
    captionHighlightWords: Array.isArray(s.captionHighlightWords) ? s.captionHighlightWords.slice(0, 3).map(String) : [],
    visualCue: String(s.visualCue || '').trim(),
    characters: Array.isArray(s.characters) && s.characters.length > 0 ? s.characters.map(String) : subjects,
    shotType: VALID_SHOT_TYPES.includes(s.shotType) ? s.shotType : 'establishing_wide',
    cameraMotion: VALID_MOTIONS.includes(s.cameraMotion) ? s.cameraMotion : 'slow_push',
    transition: VALID_TRANSITIONS.includes(s.transition) ? s.transition : 'dissolve',
    moodTheme: themeId,
    cropPreset: 'full',
    imageAssetKey: 'fin_builtin_wallstreet_hall',
    imagePrompt: String(parsed.thumbnailConcept?.visualScene || req.topic),
  }));

  const finalTitle = String(parsed.title || req.topic).trim();
  const ctaHi = 'ऐसे ही तथ्यात्मक आर्थिक और बिज़नेस डॉक्यूमेंट्री के लिए Financial Documentary Studio को सब्सक्राइब करें।';
  const ctaHg = 'Aise hi factual financial aur business documentaries ke liye Financial Documentary Studio ko subscribe karein.';

  const seo = buildMultiPlatformSeoPack({
    title: finalTitle,
    summary: String(parsed.summary || req.topic),
    epic: req.epic,
    pillar: req.pillar,
    sourceType: safeSourceType,
    sourceRef: String(parsed.sourceRef || 'Historical Archive'),
    characters: subjects,
    hookLine: hooks[0]?.spokenLine,
    ctaLoopLine: ctaHi,
  });

  return {
    title: finalTitle,
    titleHinglish: String(parsed.titleHinglish || req.topic).trim(),
    epic: req.epic,
    pillar: req.pillar,
    sourceType: safeSourceType,
    sourceRef: String(parsed.sourceRef || 'Historical Archive').trim(),
    language: 'hi',
    artStyle: 'cinematic_documentary',
    durationSec,
    targetMinutes,
    yearTag: String(parsed.yearTag || ''),
    hookMood: req.hookMood,
    selectedHookIndex: 0,
    themeId,
    characters: subjects,
    hooks,
    ctaLoopLine: ctaHi,
    ctaLoopLineHinglish: ctaHg,
    conceptBreakdownHi: String(parsed.conceptBreakdownHi || ''),
    conceptBreakdownHinglish: String(parsed.conceptBreakdownHinglish || ''),
    realFacts: Array.isArray(parsed.realFacts) ? parsed.realFacts.map(String) : [],
    thumbnailConcept: {
      visualScene: String(parsed.thumbnailConcept?.visualScene || req.topic),
      headlineHi: String(parsed.thumbnailConcept?.headlineHi || finalTitle),
      headlineHinglish: String(parsed.thumbnailConcept?.headlineHinglish || finalTitle),
      emotionCue: req.hookMood,
      colorScheme: String(parsed.thumbnailConcept?.colorScheme || 'Obsidian slate background, brushed brass accent'),
    },
    seoTitle: seo.seoTitle,
    seoTitleHinglish: `${String(parsed.titleHinglish || finalTitle)} | Financial Documentary Studio`,
    seoDescription: seo.seoDescription,
    seoDescriptionHinglish: `${String(parsed.summary || '')}\n\nSource: ${String(parsed.sourceRef || '')}\n\n${ctaHg}`,
    hashtags: seo.hashtags,
    youtubeTags: seo.youtubeTags,
    socialSeo: seo.socialSeo,
    scenes,
    generator: 'gemini-helium',
  };
}

export async function expandDocumentaryScriptWithGemini(
  req: ExpandDocumentaryRequest
): Promise<ExpandedDocumentaryResult> {
  const ai = getGeminiClient();
  const clampedMin = Math.max(5, Math.min(20, Math.round(req.targetMinutes || 10)));
  const targetWords = clampedMin * 135; // ~135 spoken Hindi/Hinglish words per minute for calm documentary pacing
  const isHindi = req.language !== 'hinglish';
  const wordsPerAct = Math.max(120, Math.round(targetWords / Math.max(1, req.scenes.length)));

  const prompt = [
    `Write a FULL, richly detailed, YouTube-ready ${clampedMin}-minute spoken narration script (approximately ${targetWords} total words across all chapters — about ${wordsPerAct} words per chapter) for the Financial Documentary Studio episode below.`,
    `Language: ${isHindi ? 'Natural, flowing, emotional Hindi in Devanagari script (NO English sentences, keep proper nouns natural).' : 'Natural Indian Hinglish in Roman script (NO Devanagari script, crisp everyday Indian creator cadence).'}`,
    `Title: ${isHindi ? req.title : req.titleHinglish || req.title}`,
    `Summary: ${req.summary || ''}`,
    `Source Reference: ${req.sourceRef}`,
    req.conceptBreakdown ? `Core Financial Concept to explain simply: ${req.conceptBreakdown}` : '',
    req.realFacts?.length ? `Verified Fact Anchors (strictly adhere to these, NEVER invent fake stats or quotes):\n- ${req.realFacts.join('\n- ')}` : '',
    `Chapter Outline:\n${req.scenes.map((sc, i) => `${i + 1}. ${sc.label} (${sc.timestampRange || ''}): ${sc.outline}`).join('\n')}`,
    'Instructions:',
    `- Hit the word budget (~${targetWords} words total) so a voiceover at normal documentary speed actually lasts ${clampedMin} minutes.`,
    '- Expand every chapter into deeply engaging voiceover narration suitable for a calm, authoritative documentary narrator.',
    '- Include concrete historical context, step-by-step money mechanics explained with everyday analogies, turning points, and smooth transitions between acts.',
    '- Do NOT use filler or repeat sentences. End with a memorable takeaway line and subtle Financial Documentary Studio outro.',
    '- Return structured JSON matching the schema.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const responseSchema = {
    type: 'object',
    properties: {
      chapters: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            chapterNumber: { type: 'number' },
            heading: { type: 'string' },
            timestampRange: { type: 'string' },
            narration: { type: 'string' },
            visualCue: { type: 'string' },
          },
          required: ['chapterNumber', 'heading', 'timestampRange', 'narration', 'visualCue'],
        },
      },
    },
    required: ['chapters'],
  };

  let interaction;
  try {
    interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      system_instruction: buildFinanceSystemInstruction(),
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: responseSchema,
      },
      store: false,
    });
  } catch (err) {
    const wrapped = new Error(`Full script expansion failed: ${err instanceof Error ? err.message : String(err)}`);
    (wrapped as Error & { statusCode?: number }).statusCode = 502;
    throw wrapped;
  }

  const rawText = interaction.output_text;
  if (!rawText || !rawText.trim()) {
    const err = new Error('Gemini returned an empty expansion response.');
    (err as Error & { statusCode?: number }).statusCode = 502;
    throw err;
  }

  const parsed = JSON.parse(rawText) as {
    chapters?: Array<{
      chapterNumber: number;
      heading: string;
      timestampRange: string;
      narration: string;
      visualCue: string;
    }>;
  };
  const chapters = (Array.isArray(parsed.chapters) ? parsed.chapters : []).map((c, idx) => ({
    chapterNumber: Number(c.chapterNumber) || idx + 1,
    heading: String(c.heading || req.scenes[idx]?.label || `Act ${idx + 1}`),
    timestampRange: String(c.timestampRange || req.scenes[idx]?.timestampRange || ''),
    narration: String(c.narration || '').trim(),
    visualCue: String(c.visualCue || '').trim(),
  }));

  const fullNarrationScript = chapters
    .map((c) => `## ${c.heading} (${c.timestampRange})\n${c.narration}`)
    .join('\n\n');
  const estimatedWordCount = fullNarrationScript.split(/\s+/).filter(Boolean).length;

  return {
    title: isHindi ? req.title : req.titleHinglish || req.title,
    language: req.language,
    targetMinutes: clampedMin,
    estimatedWordCount,
    fullNarrationScript,
    chapters,
  };
}

const CROP_CYCLE: MBCropPreset[] = [
  'full',
  'closeup_left',
  'detail_zoom',
  'closeup_center',
  'closeup_right',
  'pan_frame_left',
  'pan_frame_right',
];

function splitChapterTextIntoVisualBeats(text: string, targetWordsPerBeat = 58): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const sentences = cleaned
    .split(/(?<=[।?!.])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 1) return [cleaned];

  const beats: string[] = [];
  let bucket: string[] = [];
  let bucketWords = 0;

  for (const s of sentences) {
    const wc = s.split(/\s+/).filter(Boolean).length;
    if (bucket.length > 0 && bucketWords + wc > targetWordsPerBeat + 18) {
      beats.push(bucket.join(' '));
      bucket = [s];
      bucketWords = wc;
    } else {
      bucket.push(s);
      bucketWords += wc;
    }
  }
  if (bucket.length > 0) beats.push(bucket.join(' '));
  return beats;
}

/** Converts an expanded 7–20 min narration into ~18–40 balanced 20–35s visual scenes ready for rendering in Studio */
export function buildMultiSceneBlueprintFromExpanded(
  base: MBScriptBlueprint,
  expanded: ExpandedDocumentaryResult
): MBScriptBlueprint {
  const baseScenes = base.scenes || [];
  const scenes: MBSceneBeat[] = [];
  let cursorSec = 0;

  const fmtTime = (sec: number) => {
    const s = Math.max(0, Math.round(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  };

  expanded.chapters.forEach((ch, chIdx) => {
    const srcScene = baseScenes[chIdx] || baseScenes[chIdx % Math.max(1, baseScenes.length)];
    const beats = splitChapterTextIntoVisualBeats(ch.narration, 58);
    const effectiveBeats = beats.length > 0 ? beats : [ch.narration];

    effectiveBeats.forEach((beatText, bIdx) => {
      const words = beatText.split(/\s+/).filter(Boolean).length;
      const dur = Math.max(10, Math.min(45, Math.round(words / 2.25) + 1));
      const start = cursorSec;
      const end = cursorSec + dur;
      cursorSec = end;

      const idx = scenes.length;
      const role: MBSceneBeat['role'] =
        idx === 0
          ? 'hook'
          : chIdx === expanded.chapters.length - 1 && bIdx === effectiveBeats.length - 1
            ? 'cta'
            : srcScene?.role || (chIdx === 1 ? 'setup' : chIdx === 2 ? 'mystery' : chIdx === 3 ? 'twist' : 'reveal');

      const shortCap = beatText
        .replace(/[।!?—–,:;]+/g, ' ')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 8)
        .join(' ');

      const isHinglish = expanded.language === 'hinglish';
      scenes.push({
        sceneIndex: idx + 1,
        label: effectiveBeats.length > 1 ? `${ch.heading} · Part ${bIdx + 1}` : ch.heading,
        role,
        hookShift: bIdx === 0 && (role === 'twist' || chIdx === 1),
        durationSec: dur,
        timestampRange: `${fmtTime(start)}–${fmtTime(end)}`,
        narrationLine: beatText,
        narrationDevanagari: isHinglish ? srcScene?.narrationDevanagari || beatText : beatText,
        narrationHinglish: isHinglish ? beatText : srcScene?.narrationHinglish,
        onScreenCaption: shortCap,
        onScreenCaptionHinglish: isHinglish ? shortCap : srcScene?.onScreenCaptionHinglish,
        captionHighlightWords: srcScene?.captionHighlightWords || [],
        visualCue: ch.visualCue || srcScene?.visualCue || 'Archival financial documentary backdrop',
        characters: srcScene?.characters || base.characters || ['wall_street'],
        shotType: VALID_SHOT_TYPES[idx % VALID_SHOT_TYPES.length],
        cameraMotion: VALID_MOTIONS[idx % VALID_MOTIONS.length],
        transition: idx === 0 ? 'fade' : bIdx === 0 ? 'dissolve' : 'fade',
        moodTheme: srcScene?.moodTheme || base.themeId,
        cropPreset: CROP_CYCLE[idx % CROP_CYCLE.length],
        imageAssetKey: srcScene?.imageAssetKey || 'fin_builtin_wallstreet_hall',
        imagePrompt: ch.visualCue || srcScene?.imagePrompt || base.title,
      });
    });
  });

  const firstBeatText = scenes[0]?.narrationLine;
  const updatedHooks = (base.hooks || []).map((h, i) =>
    i === (base.selectedHookIndex || 0) && firstBeatText
      ? {
          ...h,
          spokenLine: firstBeatText,
          ...(expanded.language === 'hinglish'
            ? { spokenHinglish: firstBeatText }
            : { spokenDevanagari: firstBeatText }),
        }
      : h
  );

  return {
    ...base,
    language: expanded.language,
    durationSec: roundDurationBucket(cursorSec || expanded.targetMinutes * 60),
    targetMinutes: expanded.targetMinutes,
    hooks: updatedHooks,
    scenes,
  };
}

// Keep backward-compatible export alias
export const generateMbHinglishScriptWithGemini = generateFinancialDocumentaryWithGemini;
