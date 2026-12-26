import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Clock,
  Copy,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Film,
  FolderUp,
  Image as ImageIcon,
  Landmark,
  Languages,
  Layers,
  Loader2,
  Mic,
  Play,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { apiFetch, downloadAuthenticatedFile } from '../services/api';
import { AuthenticatedVideoPlayer } from '../components/AuthenticatedVideoPlayer';
import { MbImportJsonCsvModal } from '../components/MbImportJsonCsvModal';
import { MbRahasyaPreview } from '../components/MbRahasyaPreview';
import { MbVoiceHookAlignmentPanel } from '../components/MbVoiceHookAlignmentPanel';
import {
  MB_BRAND_DEFAULTS,
  MB_EPIC_LABELS,
  MB_HOOK_MOOD_META,
  MB_MOOD_THEME_LIST,
  MB_PILLAR_LABELS,
  MB_PILLAR_LABELS_HI,
  MB_ROLE_LABELS_HI,
  MB_SOURCE_LABELS,
  MB_VOICE_CATALOG,
  estimateScenesDurationSec,
  hasRenderableVideo,
  type MBEpic,
  type MBHookMood,
  type MBMoodThemeId,
  type MBPillar,
  type MBRenderMode,
  type MBSceneBeat,
  type MBScriptBlueprint,
  type MBScriptRecord,
  type MBStoryRecord,
  type MBVisualAssetRecord,
  type MBVoiceId,
} from '../shared/mbRahasyaTypes';
import { exportBlueprintToCsv, exportBlueprintToJson } from '../shared/documentaryImportExport';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error(`Could not read ${file.name}`));
    };
    reader.onerror = () => reject(new Error(`Failed reading ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function isSupportedImageFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  if (mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/png' || mime === 'image/webp') {
    return true;
  }
  return /\.(jpe?g|png|webp)$/i.test(file.name);
}

interface OverviewResponse {
  brand: {
    id: number | null;
    name: string;
    wordmark: string;
    handle: string;
    website: string;
    tagline: string;
    voiceProvider: MBVoiceId;
  };
  geminiConfigured: boolean;
  stats: {
    stories: number;
    visualAssets: number;
    scripts: number;
    renderedVideos: number;
  };
  themes: typeof MB_MOOD_THEME_LIST;
  assets: MBVisualAssetRecord[];
  recentScripts: MBScriptRecord[];
}

interface RenderJobSummary {
  jobId: string;
  scriptId: number | null;
  title: string;
  renderMode: string;
  aspectRatio: string;
  status: string;
  progress: number;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

type StudioTab = 'stories' | 'studio' | 'alignment' | 'vault' | 'saved';
type ScriptLanguage = 'hi' | 'hinglish';

const ALL_PILLARS = Object.keys(MB_PILLAR_LABELS) as MBPillar[];

const SERIES_OPTIONS: Array<{ id: 'all' | MBEpic; label: string }> = [
  { id: 'all', label: 'All Series' },
  { id: 'empires', label: 'Empires & Billionaires' },
  { id: 'crises', label: 'Scams, Crashes & Systems' },
  { id: 'india', label: 'India & Middle Class' },
];

export const MbRahasyaStudioPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as StudioTab) || 'stories';

  const [tab, setTab] = useState<StudioTab>(initialTab);
  const [lang, setLang] = useState<ScriptLanguage>('hi');
  const [seriesFilter, setSeriesFilter] = useState<'all' | MBEpic>('all');
  const [pillarFilter, setPillarFilter] = useState<'all' | MBPillar>('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStoryId, setSelectedStoryId] = useState<number | null>(null);
  const [selectedHookIdx, setSelectedHookIdx] = useState(0);

  // Active Studio Script State
  const [activeScript, setActiveScript] = useState<MBScriptRecord | null>(null);
  const [activeSceneIndex, setActiveSceneIndex] = useState(0);
  const [videoFormat, setVideoFormat] = useState<'16:9' | '9:16'>('16:9');
  const [renderMode, setRenderMode] = useState<MBRenderMode>('fast');
  const [renderJobId, setRenderJobId] = useState<string | null>(null);
  const [renderStatus, setRenderStatus] = useState<{ status: string; progress: number; error?: string } | null>(null);

  // Bulk Render Selection & Import Modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [bulkSelectedIds, setBulkSelectedIds] = useState<number[]>([]);

  // Vault upload & Bulk Folder/Multi-Image Upload
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bulkVaultFilesInputRef = useRef<HTMLInputElement | null>(null);
  const bulkVaultFolderInputRef = useRef<HTMLInputElement | null>(null);
  const bulkStudioFilesInputRef = useRef<HTMLInputElement | null>(null);
  const bulkStudioFolderInputRef = useRef<HTMLInputElement | null>(null);
  const [bulkUploadProgress, setBulkUploadProgress] = useState<{
    done: number;
    total: number;
    active: boolean;
  } | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadEpic, setUploadEpic] = useState<MBEpic>('empires');
  const [uploadMood, setUploadMood] = useState<MBMoodThemeId>('wallstreet_obsidian');

  // Feedback toast
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const flash = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice((prev) => (prev?.text === text ? null : prev)), 5000);
  };

  useEffect(() => {
    const paramTab = searchParams.get('tab') as StudioTab | null;
    if (paramTab && ['stories', 'studio', 'alignment', 'vault', 'saved'].includes(paramTab)) {
      setTab(paramTab);
    }
  }, [searchParams]);

  const switchTab = (next: StudioTab) => {
    setTab(next);
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'stories') nextParams.delete('tab');
    else nextParams.set('tab', next);
    setSearchParams(nextParams, { replace: true });
  };

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchQuery(searchInput.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Data queries
  const { data: overview } = useQuery({
    queryKey: ['mb-overview'],
    queryFn: () => apiFetch<OverviewResponse>('/mb/overview'),
  });

  const { data: storiesData, isLoading: storiesLoading } = useQuery({
    queryKey: ['mb-stories', seriesFilter, pillarFilter, searchQuery],
    queryFn: () => {
      const qs = new URLSearchParams({ limit: '500', offset: '0' });
      if (seriesFilter !== 'all') qs.set('epic', seriesFilter);
      if (pillarFilter !== 'all') qs.set('pillar', pillarFilter);
      if (searchQuery) qs.set('q', searchQuery);
      return apiFetch<{ stories: MBStoryRecord[]; total: number }>(`/mb/stories?${qs.toString()}`);
    },
  });

  const { data: allStoriesForCount } = useQuery({
    queryKey: ['mb-stories-all-summary'],
    queryFn: () => apiFetch<{ stories: MBStoryRecord[]; total: number }>('/mb/stories?limit=500&offset=0'),
  });

  const { data: assetsData } = useQuery({
    queryKey: ['mb-assets'],
    queryFn: () => apiFetch<{ assets: MBVisualAssetRecord[] }>('/mb/assets'),
  });

  const { data: scriptsData } = useQuery({
    queryKey: ['mb-scripts'],
    queryFn: () => apiFetch<{ scripts: MBScriptRecord[] }>('/mb/scripts'),
  });

  const { data: renderJobsData } = useQuery({
    queryKey: ['mb-render-jobs'],
    queryFn: () => apiFetch<{ jobs: RenderJobSummary[] }>('/mb/render-jobs?limit=60'),
    refetchInterval: (query) => {
      const list = query.state.data?.jobs || [];
      const hasActive = list.some((j) => j.status === 'QUEUED' || j.status === 'RUNNING' || j.status === 'PENDING');
      return hasActive ? 2500 : tab === 'saved' ? 8000 : false;
    },
  });

  const stories = storiesData?.stories || [];
  const allStories = allStoriesForCount?.stories || [];
  const assets = assetsData?.assets || overview?.assets || [];
  const scripts = scriptsData?.scripts || [];
  const recentRenderJobs = renderJobsData?.jobs || [];
  const latestJobByScriptId = useMemo(() => {
    const map = new Map<number, RenderJobSummary>();
    for (const j of recentRenderJobs) {
      if (j.scriptId && !map.has(j.scriptId)) {
        map.set(j.scriptId, j);
      }
    }
    return map;
  }, [recentRenderJobs]);

  const pillarCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of allStories) {
      map[s.pillar] = (map[s.pillar] || 0) + 1;
    }
    return map;
  }, [allStories]);

  const selectedStory = useMemo(() => {
    if (!stories.length) return null;
    return stories.find((s) => s.id === selectedStoryId) || stories[0];
  }, [stories, selectedStoryId]);

  useEffect(() => {
    if (selectedStory && selectedStory.id !== selectedStoryId) {
      setSelectedStoryId(selectedStory.id);
      setSelectedHookIdx(selectedStory.script.selectedHookIndex || 0);
    }
  }, [selectedStory, selectedStoryId]);

  useEffect(() => {
    if (!activeScript && scripts.length > 0) {
      setActiveScript(scripts[0]);
    }
  }, [activeScript, scripts]);

  // Poll render job if active
  useEffect(() => {
    if (!renderJobId) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await apiFetch<{ job?: { status: string; progress?: number; error?: string }; status?: string; progress?: number; error?: string }>(
          `/mb/render-jobs/${encodeURIComponent(renderJobId)}`
        );
        const st = res.job?.status || res.status || 'RUNNING';
        const pr = res.job?.progress ?? res.progress ?? 0;
        const err = res.job?.error || res.error;
        if (!cancelled) setRenderStatus({ status: st, progress: pr, error: err });
        if (st === 'COMPLETED' || st === 'FAILED' || st === 'CANCELLED') {
          queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
          queryClient.invalidateQueries({ queryKey: ['mb-overview'] });
          if (st === 'COMPLETED') {
            flash('ok', 'Documentary video render completed.');
            if (activeScript) {
              const refreshed = await apiFetch<{ script: MBScriptRecord }>(`/mb/scripts/${activeScript.id}`);
              if (!cancelled) setActiveScript(refreshed.script);
            }
          } else if (err) {
            flash('err', `Render failed: ${err}`);
          }
          return;
        }
      } catch {
        // retry silently
      }
      if (!cancelled) window.setTimeout(poll, 2000);
    };
    poll();
    return () => {
      cancelled = true;
    };
  }, [renderJobId, queryClient, activeScript]);

  // Mutations
  const loadStoryMut = useMutation({
    mutationFn: (p: { storyId: number; hookMood?: MBHookMood; themeId?: MBMoodThemeId }) =>
      apiFetch<{ script: MBScriptRecord }>('/mb/scripts/from-story', {
        method: 'POST',
        body: JSON.stringify(p),
      }),
    onSuccess: (res) => {
      setActiveScript(res.script);
      setActiveSceneIndex(0);
      queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
      queryClient.invalidateQueries({ queryKey: ['mb-overview'] });
      switchTab('studio');
      flash('ok', 'Documentary loaded into Script & Video Studio.');
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Failed to load documentary.'),
  });

  const bulkRenderMut = useMutation({
    mutationFn: (scriptIds: number[]) =>
      apiFetch<{ queued: boolean; queuedCount: number; jobs: Array<{ jobId: string; scriptId: number }> }>('/mb/scripts/bulk-render', {
        method: 'POST',
        body: JSON.stringify({ scriptIds, aspectRatio: videoFormat, renderMode }),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['mb-render-jobs'] });
      queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
      if (res.jobs[0]) {
        setRenderJobId(res.jobs[0].jobId);
      }
      flash('ok', `Queued ${res.queuedCount} video render(s) in ${renderMode === 'fast' ? 'Fast 720p' : 'Cinema 1080p'} mode.`);
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Bulk render queueing failed.'),
  });

  const updateScriptMut = useMutation({
    mutationFn: (patch: { id: number; selectedHookIndex?: number; voiceProvider?: MBVoiceId; themeId?: MBMoodThemeId; script?: MBScriptBlueprint }) =>
      apiFetch<{ script: MBScriptRecord }>(`/mb/scripts/${patch.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    onSuccess: (res) => {
      setActiveScript(res.script);
      queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Could not save script update.'),
  });

  const renderVideoMut = useMutation({
    mutationFn: (scriptId: number) =>
      apiFetch<{ jobId: string }>(`/mb/scripts/${scriptId}/render-video`, {
        method: 'POST',
        body: JSON.stringify({ aspectRatio: videoFormat, renderMode }),
      }),
    onSuccess: (res) => {
      setRenderJobId(res.jobId);
      setRenderStatus({ status: 'QUEUED', progress: 0 });
      flash(
        'ok',
        `${videoFormat === '16:9' ? '16:9 YouTube' : '9:16 Short'} (${renderMode === 'fast' ? 'Fast 720p ~5x' : 'Cinema 1080p'}) rendering started.`
      );
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Could not start video render.'),
  });

  const deleteScriptMut = useMutation({
    mutationFn: (id: number) => apiFetch(`/mb/scripts/${id}`, { method: 'DELETE' }),
    onSuccess: (_res, deletedId) => {
      queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
      queryClient.invalidateQueries({ queryKey: ['mb-overview'] });
      if (activeScript?.id === deletedId) setActiveScript(null);
      flash('ok', 'Draft removed.');
    },
  });

  const uploadAssetMut = useMutation({
    mutationFn: async (file: File) => {
      const dataUrl = await readFileAsDataUrl(file);
      return apiFetch<{ asset: MBVisualAssetRecord }>('/mb/assets/upload', {
        method: 'POST',
        body: JSON.stringify({
          title: uploadTitle.trim() || file.name.replace(/\.[^.]+$/, ''),
          epic: uploadEpic,
          characters: [uploadEpic === 'india' ? 'indian_market' : 'wall_street'],
          moodTags: [uploadMood],
          shotType: 'establishing_wide',
          dataUrl,
        }),
      });
    },
    onSuccess: () => {
      setUploadTitle('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      queryClient.invalidateQueries({ queryKey: ['mb-assets'] });
      queryClient.invalidateQueries({ queryKey: ['mb-overview'] });
      flash('ok', 'Visual asset uploaded to vault.');
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Asset upload failed.'),
  });

  const deleteAssetMut = useMutation({
    mutationFn: (id: number) => apiFetch(`/mb/assets/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['mb-assets'] });
      queryClient.invalidateQueries({ queryKey: ['mb-overview'] });
      flash('ok', 'Uploaded image removed from vault.');
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Could not delete asset.'),
  });

  const autoAssignDualMut = useMutation({
    mutationFn: (p: { scriptId: number; assetIds?: number[]; preferUploadedOnly?: boolean }) =>
      apiFetch<{ script: MBScriptRecord; assignedCount: number }>(
        `/mb/scripts/${p.scriptId}/auto-assign-dual-images`,
        {
          method: 'POST',
          body: JSON.stringify({
            assetIds: p.assetIds,
            preferUploadedOnly: p.preferUploadedOnly,
          }),
        }
      ),
    onSuccess: (res) => {
      setActiveScript(res.script);
      queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
      flash('ok', `Assigned 2 distinct shots (Shot A + Shot B) across ${res.assignedCount} scenes.`);
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Dual-image assignment failed.'),
  });

  const handleBulkImageFiles = async (fileList: FileList | null, autoPairIntoActiveScript: boolean) => {
    if (!fileList || fileList.length === 0) return;
    const validFiles = Array.from(fileList)
      .filter(isSupportedImageFile)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

    if (validFiles.length === 0) {
      flash('err', 'No supported JPEG, PNG, or WebP images were found in the selection.');
      return;
    }

    const epicToUse = activeScript?.epic || uploadEpic;
    const moodToUse = activeScript?.themeId || uploadMood;
    const charTag = epicToUse === 'india' ? 'indian_market' : 'wall_street';

    setBulkUploadProgress({ done: 0, total: validFiles.length, active: true });
    const uploadedIds: number[] = [];
    const errors: string[] = [];

    try {
      const CHUNK_SIZE = 4;
      for (let i = 0; i < validFiles.length; i += CHUNK_SIZE) {
        const chunk = validFiles.slice(i, i + CHUNK_SIZE);
        const items = await Promise.all(
          chunk.map(async (f, idx) => ({
            title: f.name.replace(/\.[^.]+$/, '').slice(0, 115) || `Scene Frame ${i + idx + 1}`,
            epic: epicToUse,
            characters: [charTag],
            moodTags: [moodToUse],
            shotType: (idx % 2 === 0 ? 'establishing_wide' : 'dramatic_closeup') as
              | 'establishing_wide'
              | 'dramatic_closeup',
            dataUrl: await readFileAsDataUrl(f),
          }))
        );

        const res = await apiFetch<{ uploaded: MBVisualAssetRecord[]; errors?: string[] }>('/mb/assets/upload-batch', {
          method: 'POST',
          body: JSON.stringify({ items }),
        });
        for (const asset of res.uploaded || []) {
          uploadedIds.push(asset.id);
        }
        if (res.errors && res.errors.length > 0) {
          errors.push(...res.errors);
        }
        setBulkUploadProgress({
          done: Math.min(validFiles.length, i + chunk.length),
          total: validFiles.length,
          active: true,
        });
      }

      await queryClient.invalidateQueries({ queryKey: ['mb-assets'] });
      await queryClient.invalidateQueries({ queryKey: ['mb-overview'] });

      if (autoPairIntoActiveScript && activeScript && uploadedIds.length > 0) {
        autoAssignDualMut.mutate({ scriptId: activeScript.id, assetIds: uploadedIds });
      } else {
        flash(
          uploadedIds.length > 0 ? 'ok' : 'err',
          `Uploaded ${uploadedIds.length} of ${validFiles.length} images to Visual Vault.${
            errors.length ? ` (${errors.length} failed)` : ''
          }`
        );
      }
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Batch upload failed.');
    } finally {
      setBulkUploadProgress(null);
    }
  };

  const updateSceneShot = (sceneIdx: number, slot: 'A' | 'B', assetKey: string) => {
    if (!activeScript) return;
    const chosen = assets.find((a) => a.assetKey === assetKey);
    if (!chosen) return;
    const nextScenes = activeScript.script.scenes.map((sc, i): MBSceneBeat => {
      if (i !== sceneIdx) return sc;
      if (slot === 'A') {
        return {
          ...sc,
          imageAssetKey: chosen.assetKey,
          imageAssetId: chosen.id,
          imageTitle: chosen.title,
        };
      }
      return {
        ...sc,
        secondaryImageAssetKey: chosen.assetKey,
        secondaryImageAssetId: chosen.id,
        secondaryImageTitle: chosen.title,
      };
    });
    const nextBlueprint: MBScriptBlueprint = { ...activeScript.script, scenes: nextScenes };
    setActiveScript({ ...activeScript, script: nextBlueprint });
    updateScriptMut.mutate({ id: activeScript.id, script: nextBlueprint });
  };

  const copyText = (key: string, value: string, label = 'Copied to clipboard') => {
    navigator.clipboard.writeText(value).then(() => {
      setCopiedKey(key);
      flash('ok', label);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    });
  };

  const downloadTextFile = (filename: string, content: string, mime = 'text/plain;charset=utf-8') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  };

  const buildYoutubePack = (story: MBStoryRecord, activeLang: ScriptLanguage) => {
    const bp = story.script;
    const title = activeLang === 'hi' ? bp.title : bp.titleHinglish || bp.title;
    const concept =
      activeLang === 'hi' ? bp.conceptBreakdownHi : bp.conceptBreakdownHinglish || bp.conceptBreakdownHi;
    const hookLines = (bp.hooks || []).map((h, i) => {
      const txt = activeLang === 'hi' ? h.spokenDevanagari || h.spokenLine : h.spokenHinglish || h.spokenLine;
      return `Hook ${i + 1} (${MB_HOOK_MOOD_META[h.mood]?.label || h.mood}): ${txt}`;
    });
    const acts = bp.scenes.map((sc, i) => {
      const narration =
        activeLang === 'hi' ? sc.narrationDevanagari || sc.narrationLine : sc.narrationHinglish || sc.narrationLine;
      return `${i + 1}. ${sc.label} [${sc.timestampRange || `${sc.durationSec}s`}]\n   ${narration}\n   Visual Cue: ${sc.visualCue || 'Archival financial b-roll'}`;
    });

    return [
      `YOUTUBE TITLE (${activeLang === 'hi' ? 'Hindi' : 'Hinglish'}):`,
      title,
      '',
      `SERIES: ${MB_EPIC_LABELS[story.epic]} | CATEGORY: ${MB_PILLAR_LABELS[story.pillar]} | YEAR: ${bp.yearTag || 'Historical'}`,
      `SOURCE: ${story.sourceRef}`,
      '',
      'THUMBNAIL CONCEPT:',
      `- Headline: ${activeLang === 'hi' ? bp.thumbnailConcept?.headlineHi || title : bp.thumbnailConcept?.headlineHinglish || title}`,
      `- Visual: ${bp.thumbnailConcept?.visualScene || 'High-contrast archival documentary composition'}`,
      `- Palette: ${bp.thumbnailConcept?.colorScheme || 'Obsidian slate & bullion gold'}`,
      '',
      'OPENING HOOKS:',
      ...hookLines,
      '',
      'CORE CONCEPT EXPLAINED:',
      concept || story.summary,
      '',
      'VERIFIED REAL FACTS:',
      ...(bp.realFacts || []).map((f) => `- ${f}`),
      '',
      'DOCUMENTARY SCENES:',
      ...acts,
      '',
      'HASHTAGS:',
      (bp.hashtags || MB_BRAND_DEFAULTS.hashtags).join(' '),
    ].join('\n');
  };

  return (
    <div className="space-y-6">
      {/* Studio Header Banner */}
      <section className="bg-[#0F172A] text-white rounded-xl border border-slate-800 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D4A754]">
            <Landmark className="h-3.5 w-3.5" />
            <span>Financial Documentary Studio</span>
          </div>
          <h1 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-white">
            {overview?.stats.stories ?? allStories.length} YouTube Documentary Stories — Hindi & Hinglish
          </h1>
          <p className="text-xs text-slate-300 max-w-2xl">
            Upload single or multi-story JSON / CSV scripts with full scenes and hooks, select any story, and render or bulk-queue Hindi/Hinglish MP4 documentaries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="rounded-lg bg-slate-800/85 border border-slate-700 px-3.5 py-2 text-center min-w-[78px]">
            <div className="text-lg font-bold text-[#D4A754] tabular-nums">
              {overview?.stats.stories ?? allStories.length}
            </div>
            <div className="text-[10px] uppercase tracking-wider text-slate-300">Stories</div>
          </div>
          <div className="rounded-lg bg-slate-800/85 border border-slate-700 px-3.5 py-2 text-center min-w-[78px]">
            <div className="text-lg font-bold text-white tabular-nums">{overview?.stats.scripts ?? scripts.length}</div>
            <div className="text-[10px] uppercase tracking-wider text-slate-300">Drafts</div>
          </div>
          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#B8862D] hover:bg-[#D4A754] text-[#090D16] text-xs font-bold transition-colors whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            <span>Upload JSON / CSV Stories</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('saved')}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[#D4A754]/50 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Film className="h-3.5 w-3.5 text-[#D4A754]" />
            <span>Select Story & Bulk Render</span>
          </button>
        </div>
      </section>

      {notice && (
        <div
          className={`px-4 py-3 rounded-lg text-xs font-medium border flex items-center justify-between gap-3 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notification">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Navigation Tabs + Global Language Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E6EC] pb-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'stories' as StudioTab, label: `Documentary Vault (${allStories.length || 5})`, icon: BookOpen },
            { id: 'studio' as StudioTab, label: 'Script & Video Studio', icon: Wand2 },
            { id: 'alignment' as StudioTab, label: 'Voice & Hook Sync', icon: Mic },
            { id: 'vault' as StudioTab, label: `Visual Vault (${assets.length})`, icon: ImageIcon },
            { id: 'saved' as StudioTab, label: `Saved Drafts (${scripts.length})`, icon: Film },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0F172A] text-white'
                    : 'bg-white border border-[#E2E6EC] text-[#475569] hover:text-[#0F172A] hover:bg-[#F6F7F9]'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#D4A754]' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg border border-[#E2E6EC] bg-white p-1">
          <Languages className="h-3.5 w-3.5 text-[#64748B] ml-1.5 mr-0.5" />
          <button
            type="button"
            onClick={() => setLang('hi')}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
              lang === 'hi' ? 'bg-[#0F172A] text-white' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            हिंदी (Devanagari)
          </button>
          <button
            type="button"
            onClick={() => setLang('hinglish')}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
              lang === 'hinglish' ? 'bg-[#0F172A] text-white' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Hinglish (Roman)
          </button>
        </div>
      </div>

      {/* ============================ TAB 1: 300-STORY VAULT ============================ */}
      {tab === 'stories' && (
        <div className="space-y-4">
          {/* Filter Toolbar */}
          <div className="bg-white rounded-xl border border-[#E2E6EC] p-3.5 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="h-4 w-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search stories, founders, crashes, companies, or Hindi/Hinglish keywords..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:border-[#B8862D]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {SERIES_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSeriesFilter(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap ${
                    seriesFilter === opt.id
                      ? 'bg-[#0F172A] text-white border-[#0F172A]'
                      : 'bg-[#F6F7F9] text-[#475569] border-[#E2E6EC] hover:text-[#0F172A]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by documentary category"
              value={pillarFilter}
              onChange={(e) => setPillarFilter(e.target.value as 'all' | MBPillar)}
              className="px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A] focus:outline-none focus:border-[#B8862D]"
            >
              <option value="all">All Categories ({allStories.length || 5})</option>
              {ALL_PILLARS.map((p) => (
                <option key={p} value={p}>
                  {lang === 'hi' ? `${MB_PILLAR_LABELS[p]} — ${MB_PILLAR_LABELS_HI[p]}` : MB_PILLAR_LABELS[p]} (
                  {pillarCounts[p] ?? 0})
                </option>
              ))}
            </select>
          </div>

          {/* Master-Detail Workspace */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Story List */}
            <div className="xl:col-span-5 bg-white rounded-xl border border-[#E2E6EC] overflow-hidden flex flex-col max-h-[760px]">
              <div className="px-4 py-3 border-b border-[#E2E6EC] flex items-center justify-between text-xs">
                <span className="font-semibold text-[#0F172A] tabular-nums">
                  {stories.length} Matching Documentaries
                </span>
                <span className="text-[#64748B]">Select to inspect or render</span>
              </div>

              {storiesLoading ? (
                <div className="py-16 flex justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-[#B8862D]" />
                </div>
              ) : stories.length === 0 ? (
                <div className="py-16 px-6 text-center text-xs text-[#64748B]">
                  No documentaries match your search or category filter.
                </div>
              ) : (
                <div className="overflow-y-auto divide-y divide-[#EEF1F5]">
                  {stories.map((story, idx) => {
                    const active = selectedStory?.id === story.id;
                    const displayTitle =
                      lang === 'hi' ? story.script.title || story.title : story.script.titleHinglish || story.title;
                    return (
                      <button
                        key={story.id}
                        type="button"
                        onClick={() => {
                          setSelectedStoryId(story.id);
                          setSelectedHookIdx(story.script.selectedHookIndex || 0);
                        }}
                        className={`w-full text-left px-4 py-3.5 transition-colors space-y-1.5 ${
                          active ? 'bg-[#F1F5F9]' : 'bg-white hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider">
                          <span className={active ? 'text-[#B8862D]' : 'text-[#64748B]'}>
                            {String(idx + 1).padStart(3, '0')} · {MB_PILLAR_LABELS[story.pillar]}
                          </span>
                          <span className="text-[#64748B] tabular-nums shrink-0">
                            {story.script.yearTag ? `${story.script.yearTag} · ` : ''}
                            {story.script.targetMinutes || 15}m
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-[#0F172A] leading-snug line-clamp-2">
                          {displayTitle}
                        </div>
                        <div className="text-[11px] text-[#64748B] line-clamp-1">{story.sourceRef}</div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Detail Panel */}
            <div className="xl:col-span-7 space-y-4">
              {selectedStory ? (
                <article className="bg-white rounded-xl border border-[#E2E6EC] p-5 sm:p-6 space-y-6">
                  {/* Top Metadata + Title */}
                  <div className="space-y-3 border-b border-[#E2E6EC] pb-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#B8862D]">
                        <span>{MB_EPIC_LABELS[selectedStory.epic]}</span>
                        <span className="text-[#CBD5E1]">·</span>
                        <span className="text-[#475569]">
                          {lang === 'hi'
                            ? MB_PILLAR_LABELS_HI[selectedStory.pillar]
                            : MB_PILLAR_LABELS[selectedStory.pillar]}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-[#64748B] tabular-nums">
                        <Clock className="h-3.5 w-3.5" />
                        <span>{selectedStory.script.targetMinutes || 15} min YouTube Documentary</span>
                        {selectedStory.script.yearTag && (
                          <>
                            <span className="text-[#CBD5E1]">·</span>
                            <span>{selectedStory.script.yearTag}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#0F172A] leading-snug">
                      {lang === 'hi'
                        ? selectedStory.script.title || selectedStory.title
                        : selectedStory.script.titleHinglish || selectedStory.title}
                    </h2>
                    <p className="text-xs text-[#475569] leading-relaxed">
                      {lang === 'hi'
                        ? selectedStory.summary
                        : selectedStory.script.seoDescriptionHinglish?.split('\n')[0] || selectedStory.summary}
                    </p>
                    <div className="text-[11px] text-[#64748B]">
                      Source: <span className="font-medium text-[#0F172A]">{selectedStory.sourceRef}</span> (
                      {MB_SOURCE_LABELS[selectedStory.sourceType] || 'Historical Record'})
                    </div>

                    {/* Action Bar */}
                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      <button
                        type="button"
                        disabled={loadStoryMut.isPending}
                        onClick={() => loadStoryMut.mutate({ storyId: selectedStory.id })}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold disabled:opacity-60"
                      >
                        {loadStoryMut.isPending ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4A754]" />
                        ) : (
                          <Wand2 className="h-3.5 w-3.5 text-[#D4A754]" />
                        )}
                        <span>Open in Studio & Create Video</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            `yt-${selectedStory.id}`,
                            buildYoutubePack(selectedStory, lang),
                            'YouTube documentary pack copied.'
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F6F7F9] hover:bg-[#E2E6EC] border border-[#E2E6EC] text-xs font-semibold text-[#0F172A]"
                      >
                        {copiedKey === `yt-${selectedStory.id}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>Copy Pack</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            `${selectedStory.storyKey}.json`,
                            exportBlueprintToJson(selectedStory.script),
                            'application/json;charset=utf-8'
                          )
                        }
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-white hover:bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-medium text-[#0F172A]"
                      >
                        <FileCode2 className="h-3.5 w-3.5 text-[#B8862D]" />
                        <span>JSON</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            `${selectedStory.storyKey}.csv`,
                            exportBlueprintToCsv(selectedStory.script, selectedStory.storyKey),
                            'text/csv;charset=utf-8'
                          )
                        }
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-white hover:bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-medium text-[#0F172A]"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                        <span>CSV</span>
                      </button>
                    </div>
                  </div>

                  {/* YouTube Thumbnail Concept */}
                  {selectedStory.script.thumbnailConcept && (
                    <div className="rounded-xl bg-[#0F172A] text-white p-4 space-y-2 border border-slate-800">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-[#D4A754]">
                        <span>YouTube Thumbnail Concept</span>
                        <span className="text-slate-400">
                          {selectedStory.script.thumbnailConcept.colorScheme}
                        </span>
                      </div>
                      <div className="text-base font-bold leading-snug text-white">
                        {lang === 'hi'
                          ? selectedStory.script.thumbnailConcept.headlineHi
                          : selectedStory.script.thumbnailConcept.headlineHinglish}
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {selectedStory.script.thumbnailConcept.visualScene}
                      </p>
                    </div>
                  )}

                  {/* Opening Hooks */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                        Opening Hooks ({selectedStory.script.hooks?.length || 0})
                      </h3>
                      <div className="flex flex-wrap gap-1.5">
                        {(selectedStory.script.hooks || []).map((h, i) => (
                          <button
                            key={`${selectedStory.id}-h-${i}`}
                            type="button"
                            onClick={() => setSelectedHookIdx(i)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-medium border ${
                              selectedHookIdx === i
                                ? 'bg-[#0F172A] text-white border-[#0F172A]'
                                : 'bg-[#F6F7F9] text-[#475569] border-[#E2E6EC]'
                            }`}
                          >
                            {MB_HOOK_MOOD_META[h.mood]?.label || h.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {selectedStory.script.hooks?.[selectedHookIdx] && (
                      <div className="p-3.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A] leading-relaxed font-medium">
                        {lang === 'hi'
                          ? selectedStory.script.hooks[selectedHookIdx].spokenDevanagari ||
                            selectedStory.script.hooks[selectedHookIdx].spokenLine
                          : selectedStory.script.hooks[selectedHookIdx].spokenHinglish ||
                            selectedStory.script.hooks[selectedHookIdx].spokenLine}
                      </div>
                    )}
                  </div>

                  {/* Concept Breakdown + Verified Facts */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] p-4 space-y-2">
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#B8862D]">
                        Finance Concept Explained Simply
                      </h3>
                      <p className="text-xs text-[#0F172A] leading-relaxed">
                        {lang === 'hi'
                          ? selectedStory.script.conceptBreakdownHi || selectedStory.summary
                          : selectedStory.script.conceptBreakdownHinglish ||
                            selectedStory.script.conceptBreakdownHi ||
                            selectedStory.summary}
                      </p>
                    </div>

                    <div className="rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] p-4 space-y-2">
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#0F5132]">
                        Verified Real Facts ({selectedStory.script.realFacts?.length || 0})
                      </h3>
                      <ul className="space-y-1.5 text-xs text-[#0F172A] list-disc pl-4">
                        {(selectedStory.script.realFacts || []).map((fact, fi) => (
                          <li key={fi} className="leading-relaxed">
                            {fact}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* 6-Act Timestamped Outline */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                      6-Act Documentary Storyboard ({selectedStory.script.targetMinutes || 15} Minutes)
                    </h3>
                    <div className="divide-y divide-[#E2E6EC] border border-[#E2E6EC] rounded-xl overflow-hidden">
                      {selectedStory.script.scenes.map((sc, i) => (
                        <div key={i} className="p-4 bg-white space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-bold text-[#0F172A]">
                              Act {i + 1}: {sc.label}
                            </span>
                            <span className="font-mono text-[#B8862D] tabular-nums">
                              {sc.timestampRange || `${sc.durationSec}s`} ·{' '}
                              {lang === 'hi' ? MB_ROLE_LABELS_HI[sc.role] : sc.role.toUpperCase()}
                            </span>
                          </div>
                          <p className="text-xs text-[#334155] leading-relaxed">
                            {lang === 'hi'
                              ? sc.narrationDevanagari || sc.narrationLine
                              : sc.narrationHinglish || sc.narrationLine}
                          </p>
                          {sc.visualCue && (
                            <p className="text-[11px] text-[#64748B]">
                              <span className="font-semibold text-[#475569]">Visual cue:</span> {sc.visualCue}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </article>
              ) : (
                <div className="bg-white rounded-xl border border-[#E2E6EC] p-12 text-center text-xs text-[#64748B]">
                  Select a documentary from the list to inspect its hooks, facts, thumbnail concept, and script outline.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================ TAB 2: SCRIPT & VIDEO STUDIO ============================ */}
      {tab === 'studio' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-7 space-y-4">
            {activeScript ? (() => {
              const estSpeechSec = estimateScenesDurationSec(activeScript.script.scenes || []);
              const estSpeechMin = Math.max(0.2, Math.round((estSpeechSec / 60) * 10) / 10);
              const totalWordCount = (activeScript.script.scenes || []).reduce((acc, sc) => {
                const txt =
                  lang === 'hinglish'
                    ? sc.narrationHinglish || sc.narrationLine || ''
                    : sc.narrationDevanagari || sc.narrationLine || '';
                return acc + txt.trim().split(/\s+/).filter(Boolean).length;
              }, 0);
              return (
              <div className="bg-white rounded-xl border border-[#E2E6EC] p-5 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E6EC] pb-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-[#B8862D]">
                      <span>
                        {MB_EPIC_LABELS[activeScript.epic]} · {MB_PILLAR_LABELS[activeScript.pillar]}
                      </span>
                      <span className="text-[#CBD5E1]">·</span>
                      <span className="font-mono text-[#0F172A] tabular-nums">
                        ~{estSpeechMin} min · {totalWordCount} words · {activeScript.script.scenes.length} scenes
                      </span>
                    </div>
                    <h2 className="font-display text-lg font-semibold text-[#0F172A]">
                      {lang === 'hi'
                        ? activeScript.script.title || activeScript.title
                        : activeScript.script.titleHinglish || activeScript.title}
                    </h2>
                  </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {scripts.length > 1 && (
                        <select
                          aria-label="Switch uploaded story"
                          value={activeScript.id}
                          onChange={(e) => {
                            const next = scripts.find((s) => s.id === Number(e.target.value));
                            if (next) {
                              setActiveScript(next);
                              setActiveSceneIndex(0);
                            }
                          }}
                          className="max-w-[260px] px-2.5 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-semibold text-[#0F172A]"
                        >
                          {scripts.map((s) => (
                            <option key={s.id} value={s.id}>
                              #{s.id} — {s.title.slice(0, 48)} ({s.script.scenes.length} scenes)
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        disabled={renderVideoMut.isPending}
                        onClick={() => renderVideoMut.mutate(activeScript.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold disabled:opacity-60"
                      >
                        {renderVideoMut.isPending ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4A754]" />
                        ) : (
                          <Play className="h-3.5 w-3.5 text-[#D4A754]" />
                        )}
                        <span>Render Video</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowImportModal(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-semibold text-[#0F172A]"
                      >
                        <Upload className="h-3.5 w-3.5 text-[#B8862D]" />
                        <span>Import JSON/CSV</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            `script_${activeScript.id}.json`,
                            exportBlueprintToJson(activeScript.script, activeScript.voiceProvider),
                            'application/json;charset=utf-8'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-white border border-[#E2E6EC] text-xs font-medium text-[#0F172A]"
                      >
                        <FileCode2 className="h-3.5 w-3.5 text-[#B8862D]" />
                        <span>JSON</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            `script_${activeScript.id}.csv`,
                            exportBlueprintToCsv(activeScript.script, `script_${activeScript.id}`, activeScript.voiceProvider),
                            'text/csv;charset=utf-8'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-white border border-[#E2E6EC] text-xs font-medium text-[#0F172A]"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                        <span>CSV</span>
                      </button>
                    </div>
                  </div>

                {/* Format, Speed, Voice & Theme selectors */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[#475569]">Video Format</span>
                    <select
                      value={videoFormat}
                      onChange={(e) => setVideoFormat(e.target.value as '16:9' | '9:16')}
                      className="w-full px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
                    >
                      <option value="16:9">16:9 YouTube</option>
                      <option value="9:16">9:16 Short / Reel</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[#475569] inline-flex items-center gap-1">
                      <Zap className="h-3 w-3 text-[#B8862D]" />
                      <span>Render Speed Mode</span>
                    </span>
                    <select
                      value={renderMode}
                      onChange={(e) => setRenderMode(e.target.value as MBRenderMode)}
                      className="w-full px-3 py-2 rounded-lg bg-[#FFFDF7] border border-[#D4A754]/60 text-xs font-semibold text-[#0F172A]"
                    >
                      <option value="fast">Fast 720p (~5x Faster)</option>
                      <option value="cinema">Cinema 1080p (Full FX)</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[#475569]">Narration Voice</span>
                    <select
                      value={activeScript.voiceProvider}
                      onChange={(e) =>
                        updateScriptMut.mutate({
                          id: activeScript.id,
                          voiceProvider: e.target.value as MBVoiceId,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
                    >
                      {MB_VOICE_CATALOG.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[#475569]">Visual Color Grade</span>
                    <select
                      value={activeScript.themeId}
                      onChange={(e) =>
                        updateScriptMut.mutate({
                          id: activeScript.id,
                          themeId: e.target.value as MBMoodThemeId,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
                    >
                      {MB_MOOD_THEME_LIST.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="text-[11px] text-[#64748B] bg-[#F8FAFC] border border-[#E2E6EC] rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {renderMode === 'fast'
                      ? 'Fast Mode: 720p HD, Shot A + Shot B transitions, parallel TTS & stream-copy join (~5x faster renders).'
                      : 'Cinema Mode: Full 1080p master with kinetic camera zoom, atmosphere particles & smooth xfade transitions.'}
                  </span>
                </div>

                {renderStatus && (
                  <div className="rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] p-3 text-xs flex items-center justify-between gap-3">
                    <span className="font-medium text-[#0F172A]">
                      Render Job: {renderStatus.status} ({Math.round(renderStatus.progress || 0)}%)
                    </span>
                    {renderStatus.error && (
                      <span className="text-red-700 inline-flex items-center gap-1">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {renderStatus.error}
                      </span>
                    )}
                  </div>
                )}

                {/* Dual-Slot Bulk Upload & Auto-Pair Bar */}
                {(() => {
                  const dualReadyCount = activeScript.script.scenes.filter(
                    (sc) =>
                      sc.secondaryImageAssetKey &&
                      sc.secondaryImageAssetKey !== sc.imageAssetKey
                  ).length;
                  const uploadedAssetsCount = assets.filter((a) => a.source === 'uploaded').length;
                  return (
                    <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E6EC] p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5">
                            <Layers className="h-3.5 w-3.5 text-[#B8862D]" />
                            <span>
                              2 Images Per Scene ({dualReadyCount} / {activeScript.script.scenes.length} Dual-Shot Ready)
                            </span>
                          </div>
                          <p className="text-[11px] text-[#64748B]">
                            Upload a folder of images (e.g. 01a.jpg, 01b.jpg, 02a.jpg, 02b.jpg) to auto-pair Shot A & Shot B across every scene.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={Boolean(bulkUploadProgress?.active) || autoAssignDualMut.isPending}
                            onClick={() => bulkStudioFilesInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-[11px] font-semibold disabled:opacity-60"
                          >
                            <Upload className="h-3 w-3 text-[#D4A754]" />
                            <span>Bulk Upload Images</span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(bulkUploadProgress?.active) || autoAssignDualMut.isPending}
                            onClick={() => bulkStudioFolderInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[#F1F5F9] border border-[#E2E6EC] text-[11px] font-semibold text-[#0F172A] disabled:opacity-60"
                          >
                            <FolderUp className="h-3 w-3 text-[#B8862D]" />
                            <span>Upload Folder</span>
                          </button>
                          {uploadedAssetsCount >= 2 && (
                            <button
                              type="button"
                              disabled={autoAssignDualMut.isPending}
                              onClick={() =>
                                autoAssignDualMut.mutate({
                                  scriptId: activeScript.id,
                                  preferUploadedOnly: true,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FFFDF7] border border-[#D4A754]/70 text-[11px] font-semibold text-[#8A6114]"
                            >
                              <Sparkles className="h-3 w-3" />
                              <span>Pair Uploaded ({uploadedAssetsCount})</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={autoAssignDualMut.isPending || assets.length === 0}
                            onClick={() => autoAssignDualMut.mutate({ scriptId: activeScript.id })}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#B8862D] hover:bg-[#D4A754] text-[#090D16] text-[11px] font-bold disabled:opacity-60"
                          >
                            {autoAssignDualMut.isPending ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Wand2 className="h-3 w-3" />
                            )}
                            <span>Auto-Fill 2/Scene</span>
                          </button>
                        </div>
                      </div>

                      {bulkUploadProgress?.active && (
                        <div className="text-[11px] font-semibold text-[#0F172A] bg-white border border-[#D4A754]/50 rounded-lg px-3 py-2 flex items-center gap-2">
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B8862D]" />
                          <span>
                            Uploading & auto-pairing images: {bulkUploadProgress.done} / {bulkUploadProgress.total}
                          </span>
                        </div>
                      )}

                      <input
                        ref={bulkStudioFilesInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          void handleBulkImageFiles(e.target.files, true);
                          e.currentTarget.value = '';
                        }}
                      />
                      <input
                        ref={bulkStudioFolderInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        multiple
                        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                        className="hidden"
                        onChange={(e) => {
                          void handleBulkImageFiles(e.target.files, true);
                          e.currentTarget.value = '';
                        }}
                      />
                    </div>
                  );
                })()}

                {/* Scenes */}
                <div className="space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
                    Scenes ({activeScript.script.scenes.length})
                  </div>
                  <div className="space-y-2.5">
                    {activeScript.script.scenes.map((sc, idx) => {
                      const shotAAsset =
                        assets.find((a) => sc.imageAssetId && a.id === sc.imageAssetId) ||
                        assets.find((a) => sc.imageAssetKey && a.assetKey === sc.imageAssetKey) ||
                        assets[0];
                      const shotBAsset =
                        assets.find((a) => sc.secondaryImageAssetId && a.id === sc.secondaryImageAssetId) ||
                        assets.find((a) => sc.secondaryImageAssetKey && a.assetKey === sc.secondaryImageAssetKey) ||
                        null;

                      return (
                        <div
                          key={idx}
                          onClick={() => setActiveSceneIndex(idx)}
                          className={`rounded-lg border p-3.5 space-y-2.5 transition-colors cursor-pointer ${
                            activeSceneIndex === idx
                              ? 'bg-[#F1F5F9] border-[#B8862D]'
                              : 'bg-white border-[#E2E6EC] hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-[#0F172A]">
                              Scene {idx + 1}: {sc.label}
                            </span>
                            <span className="font-mono text-[#64748B] tabular-nums">
                              {sc.timestampRange || `${sc.durationSec}s`}
                            </span>
                          </div>
                          <p className="text-xs text-[#475569] leading-relaxed">
                            {lang === 'hi'
                              ? sc.narrationDevanagari || sc.narrationLine
                              : sc.narrationHinglish || sc.narrationLine}
                          </p>

                          {/* Dual Image Slot Pickers (Shot A + Shot B) */}
                          {assets.length > 0 && (
                            <div
                              className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-[#E2E6EC]/80"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <label className="flex items-center gap-2 bg-white rounded-md border border-[#E2E6EC] px-2 py-1.5">
                                {shotAAsset ? (
                                  <img
                                    src={shotAAsset.imageUrl}
                                    alt={shotAAsset.title}
                                    className="h-7 w-11 rounded object-cover shrink-0 bg-[#0F172A]"
                                  />
                                ) : (
                                  <div className="h-7 w-11 rounded bg-slate-200 shrink-0" />
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="text-[9px] font-bold uppercase tracking-wider text-[#B8862D]">
                                    Shot A (First Half)
                                  </div>
                                  <select
                                    aria-label={`Scene ${idx + 1} Shot A image`}
                                    value={shotAAsset?.assetKey || ''}
                                    onChange={(e) => updateSceneShot(idx, 'A', e.target.value)}
                                    className="w-full text-[11px] font-medium text-[#0F172A] bg-transparent focus:outline-none truncate"
                                  >
                                    {assets.map((a) => (
                                      <option key={`a-${a.id}`} value={a.assetKey}>
                                        {a.source === 'uploaded' ? `[Uploaded] ${a.title}` : a.title}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </label>

                              <label className="flex items-center gap-2 bg-white rounded-md border border-[#E2E6EC] px-2 py-1.5">
                                {shotBAsset ? (
                                  <img
                                    src={shotBAsset.imageUrl}
                                    alt={shotBAsset.title}
                                    className="h-7 w-11 rounded object-cover shrink-0 bg-[#0F172A]"
                                  />
                                ) : (
                                  <div className="h-7 w-11 rounded bg-slate-100 border border-dashed border-slate-300 shrink-0 flex items-center justify-center text-[9px] text-slate-400">
                                    Auto
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="text-[9px] font-bold uppercase tracking-wider text-[#475569]">
                                    Shot B (Second Half)
                                  </div>
                                  <select
                                    aria-label={`Scene ${idx + 1} Shot B image`}
                                    value={shotBAsset?.assetKey || ''}
                                    onChange={(e) => updateSceneShot(idx, 'B', e.target.value)}
                                    className="w-full text-[11px] font-medium text-[#0F172A] bg-transparent focus:outline-none truncate"
                                  >
                                    {!shotBAsset && <option value="">Auto Vault Pick (Recommended)</option>}
                                    {assets.map((a) => (
                                      <option key={`b-${a.id}`} value={a.assetKey}>
                                        {a.source === 'uploaded' ? `[Uploaded] ${a.title}` : a.title}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </label>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
              );
            })() : (
              <div className="bg-white rounded-xl border border-dashed border-[#CBD5E1] p-12 text-center space-y-3">
                <FileText className="h-8 w-8 text-[#94A3B8] mx-auto" />
                <div className="text-sm font-semibold text-[#0F172A]">No Story Selected</div>
                <p className="text-xs text-[#64748B]">
                  Upload your multi-story JSON / CSV file or select an existing story to create its video.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowImportModal(true)}
                    className="px-4 py-2 rounded-lg bg-[#B8862D] hover:bg-[#D4A754] text-[#090D16] text-xs font-bold"
                  >
                    Upload JSON / CSV Stories
                  </button>
                  <button
                    type="button"
                    onClick={() => switchTab('saved')}
                    className="px-4 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-semibold"
                  >
                    Select Uploaded Story ({scripts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => switchTab('stories')}
                    className="px-4 py-2 rounded-lg bg-white border border-[#E2E6EC] text-[#0F172A] text-xs font-semibold"
                  >
                    Browse Vault ({overview?.stats.stories ?? allStories.length})
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="xl:col-span-5 space-y-4">
            {activeScript && hasRenderableVideo(activeScript) && activeScript.renderJobId ? (
              <div className="bg-white rounded-xl border border-[#E2E6EC] p-4 space-y-3">
                <div className="text-xs font-semibold text-[#0F172A]">Rendered Documentary Preview</div>
                <AuthenticatedVideoPlayer
                  playbackUrlEndpoint={`/videos/${encodeURIComponent(activeScript.renderJobId)}/playback-url`}
                  fallbackDownloadEndpoint={`/videos/${encodeURIComponent(activeScript.renderJobId)}/download`}
                  downloadFileName={`financial_documentary_${activeScript.id}.mp4`}
                  showDownloadBar
                />
              </div>
            ) : activeScript ? (
              <div className="bg-white rounded-xl border border-[#E2E6EC] p-5">
                <MbRahasyaPreview
                  blueprint={activeScript.script}
                  assets={assets}
                  activeSceneIndex={activeSceneIndex}
                  onSceneChange={setActiveSceneIndex}
                  aspectRatio={videoFormat}
                  brandWordmark={overview?.brand.wordmark || MB_BRAND_DEFAULTS.wordmark}
                  brandHandle={overview?.brand.handle || MB_BRAND_DEFAULTS.handle}
                />
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* ============================ TAB 3: VOICE & HOOK SYNC ============================ */}
      {tab === 'alignment' && (
        <MbVoiceHookAlignmentPanel
          activeScript={activeScript}
          stories={allStories}
          onUpdateActiveScript={(patch) => {
            if (!activeScript) return;
            updateScriptMut.mutate({ id: activeScript.id, ...patch });
          }}
          onLoadStoryIntoStudio={(storyId) => loadStoryMut.mutate({ storyId })}
          loadingStory={loadStoryMut.isPending}
          onOpenSceneInStudio={(sceneIdx) => {
            setActiveSceneIndex(sceneIdx);
            switchTab('studio');
          }}
        />
      )}

      {/* ============================ TAB 4: VISUAL VAULT ============================ */}
      {tab === 'vault' && (
        <div className="space-y-5">
          <div className="bg-white rounded-xl border border-[#E2E6EC] p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="Single image title (or use Bulk Upload for filenames like 01a.jpg, 01b.jpg)"
                className="flex-1 min-w-[220px] px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              />
              <select
                value={uploadEpic}
                onChange={(e) => setUploadEpic(e.target.value as MBEpic)}
                className="px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                <option value="empires">Empires & Billionaires</option>
                <option value="crises">Scams, Crashes & Systems</option>
                <option value="india">India & Middle Class</option>
              </select>
              <select
                value={uploadMood}
                onChange={(e) => setUploadMood(e.target.value as MBMoodThemeId)}
                className="px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                {MB_MOOD_THEME_LIST.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-semibold cursor-pointer">
                {uploadAssetMut.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4A754]" />
                ) : (
                  <Upload className="h-3.5 w-3.5 text-[#D4A754]" />
                )}
                <span>Upload 1 Image</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) uploadAssetMut.mutate(file);
                  }}
                />
              </label>

              <button
                type="button"
                disabled={Boolean(bulkUploadProgress?.active)}
                onClick={() => bulkVaultFilesInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#B8862D] hover:bg-[#D4A754] text-[#090D16] text-xs font-bold disabled:opacity-60"
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Bulk Upload Images</span>
              </button>

              <button
                type="button"
                disabled={Boolean(bulkUploadProgress?.active)}
                onClick={() => bulkVaultFolderInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#F6F7F9] hover:bg-[#E2E6EC] border border-[#E2E6EC] text-xs font-semibold text-[#0F172A] disabled:opacity-60"
              >
                <FolderUp className="h-3.5 w-3.5 text-[#B8862D]" />
                <span>Upload Folder</span>
              </button>
            </div>

            {bulkUploadProgress?.active && (
              <div className="text-xs font-semibold text-[#0F172A] bg-[#FFFDF7] border border-[#D4A754]/50 rounded-lg px-3 py-2 flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B8862D]" />
                <span>
                  Uploading Visual Vault batch: {bulkUploadProgress.done} / {bulkUploadProgress.total} images...
                </span>
              </div>
            )}

            <input
              ref={bulkVaultFilesInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleBulkImageFiles(e.target.files, false);
                e.currentTarget.value = '';
              }}
            />
            <input
              ref={bulkVaultFolderInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
              className="hidden"
              onChange={(e) => {
                void handleBulkImageFiles(e.target.files, false);
                e.currentTarget.value = '';
              }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {assets.map((asset) => (
              <div key={asset.id} className="bg-white rounded-xl border border-[#E2E6EC] overflow-hidden">
                <div className="aspect-video bg-[#0F172A] overflow-hidden relative">
                  <img
                    src={asset.imageUrl}
                    alt={asset.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  {asset.source === 'uploaded' && (
                    <button
                      type="button"
                      disabled={deleteAssetMut.isPending}
                      onClick={() => deleteAssetMut.mutate(asset.id)}
                      className="absolute top-2 right-2 p-1.5 rounded-md bg-slate-950/75 hover:bg-red-700 text-white"
                      aria-label={`Delete ${asset.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="p-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-[#B8862D]">
                    <span>
                      {MB_EPIC_LABELS[asset.epic] || asset.epic} · {asset.source}
                    </span>
                    <span className="font-mono text-[#64748B] truncate max-w-[120px]" title={asset.assetKey}>
                      {asset.assetKey}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-[#0F172A] truncate">{asset.title}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ============================ TAB 5: SAVED DRAFTS & BULK RENDER ============================ */}
      {tab === 'saved' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-[#E2E6EC] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setBulkSelectedIds(scripts.map((s) => s.id))}
                disabled={scripts.length === 0}
                className="px-3 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] font-semibold text-[#0F172A] hover:bg-[#EEF1F5] disabled:opacity-50"
              >
                Select All ({scripts.length})
              </button>
              <button
                type="button"
                onClick={() => setBulkSelectedIds(scripts.filter((s) => !hasRenderableVideo(s)).map((s) => s.id))}
                disabled={scripts.length === 0}
                className="px-3 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] font-semibold text-[#0F172A] hover:bg-[#EEF1F5] disabled:opacity-50"
              >
                Select Unrendered
              </button>
              {bulkSelectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setBulkSelectedIds([])}
                  className="px-3 py-1.5 rounded-lg bg-white border border-[#E2E6EC] font-medium text-[#64748B]"
                >
                  Clear ({bulkSelectedIds.length})
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Bulk render format"
                value={videoFormat}
                onChange={(e) => setVideoFormat(e.target.value as '16:9' | '9:16')}
                className="px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-medium text-[#0F172A]"
              >
                <option value="16:9">16:9 YouTube</option>
                <option value="9:16">9:16 Short</option>
              </select>
              <select
                aria-label="Bulk render speed"
                value={renderMode}
                onChange={(e) => setRenderMode(e.target.value as MBRenderMode)}
                className="px-2.5 py-1.5 rounded-lg bg-[#FFFDF7] border border-[#D4A754]/60 text-xs font-semibold text-[#0F172A]"
              >
                <option value="fast">Fast Mode (720p)</option>
                <option value="cinema">Cinema Mode (1080p)</option>
              </select>
              <button
                type="button"
                disabled={bulkSelectedIds.length === 0 || bulkRenderMut.isPending}
                onClick={() => bulkRenderMut.mutate(bulkSelectedIds)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold disabled:opacity-50"
              >
                {bulkRenderMut.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4A754]" />
                ) : (
                  <Play className="h-3.5 w-3.5 text-[#D4A754]" />
                )}
                <span>Queue Bulk Render ({bulkSelectedIds.length})</span>
              </button>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-[#E2E6EC] overflow-hidden">
            {scripts.length === 0 ? (
              <div className="p-12 text-center space-y-3 text-xs text-[#64748B]">
                <div>No uploaded stories or drafts yet. Upload a multi-story JSON / CSV file to begin.</div>
                <button
                  type="button"
                  onClick={() => setShowImportModal(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#B8862D] text-[#090D16] text-xs font-bold"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload JSON / CSV Stories</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#EEF1F5]">
                {scripts.map((sc) => {
                  const checked = bulkSelectedIds.includes(sc.id);
                  const latestJob = latestJobByScriptId.get(sc.id);
                  const sceneCount = sc.script.scenes?.length || 0;
                  const estMin = Math.max(0.2, Math.round((estimateScenesDurationSec(sc.script.scenes || []) / 60) * 10) / 10);
                  return (
                    <div key={sc.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setBulkSelectedIds((prev) => (prev.includes(sc.id) ? prev : [...prev, sc.id]));
                            } else {
                              setBulkSelectedIds((prev) => prev.filter((id) => id !== sc.id));
                            }
                          }}
                          className="mt-1 rounded border-[#CBD5E1]"
                          aria-label={`Select ${sc.title}`}
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-[#B8862D]">
                            <span>
                              {MB_EPIC_LABELS[sc.epic] || sc.epic} · {MB_PILLAR_LABELS[sc.pillar] || sc.pillar}
                            </span>
                            <span className="text-[#CBD5E1]">·</span>
                            <span className="text-[#475569] font-mono tabular-nums">
                              {sceneCount} scenes · ~{estMin} min
                            </span>
                            <span className="text-[#CBD5E1]">·</span>
                            <span className={latestJob?.status === 'FAILED' ? 'text-red-700' : 'text-[#0F172A]'}>
                              {latestJob && (latestJob.status === 'QUEUED' || latestJob.status === 'RUNNING')
                                ? `${latestJob.status} ${latestJob.progress}%`
                                : sc.status.toUpperCase()}
                            </span>
                          </div>
                          <div className="text-sm font-semibold text-[#0F172A] truncate">{sc.title}</div>
                          {latestJob?.status === 'FAILED' && latestJob.errorMessage && (
                            <div className="text-[11px] text-red-700 truncate">{latestJob.errorMessage}</div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveScript(sc);
                            setActiveSceneIndex(0);
                            switchTab('studio');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#0F172A] text-white text-xs font-semibold"
                        >
                          Select & Render
                        </button>
                        {hasRenderableVideo(sc) && sc.renderJobId && (
                          <button
                            type="button"
                            onClick={() =>
                              downloadAuthenticatedFile(
                                `/videos/${encodeURIComponent(sc.renderJobId!)}/download?download=1`,
                                `financial_documentary_${sc.id}.mp4`
                              )
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-medium text-[#0F172A]"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>MP4</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteScriptMut.mutate(sc.id)}
                          className="p-1.5 rounded-lg hover:bg-red-50 text-red-600"
                          aria-label="Delete draft"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================ JSON / CSV IMPORT & DEMO MODAL ============================ */}
      <MbImportJsonCsvModal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        onImported={(res) => {
          queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
          queryClient.invalidateQueries({ queryKey: ['mb-stories'] });
          queryClient.invalidateQueries({ queryKey: ['mb-stories-all-summary'] });
          queryClient.invalidateQueries({ queryKey: ['mb-overview'] });
          queryClient.invalidateQueries({ queryKey: ['mb-hooks'] });
          if (res.importedScripts.length > 0) {
            setActiveScript(res.importedScripts[0]);
            setActiveSceneIndex(0);
            if (res.importedScripts.length > 1) {
              setBulkSelectedIds(res.importedScripts.map((s) => s.id));
              switchTab('saved');
            } else {
              switchTab('studio');
            }
          }
          flash(
            'ok',
            `Imported ${res.importedScripts.length} story script(s), ${res.importedStories.length} vault story(ies), and ${res.importedHooksCount} hook(s).`
          );
        }}
      />
    </div>
  );
};
