import React, { useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileUp,
  Loader2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, downloadAuthenticatedFile } from '../services/api';
import {
  MB_EPIC_LABELS,
  MB_HOOK_MOOD_META,
  MB_PILLAR_LABELS,
  type MBEpic,
  type MBPillar,
  type MBScriptRecord,
  type MBStoryRecord,
} from '../shared/mbRahasyaTypes';
import {
  buildDemoHooksCsv,
  buildDemoJsonPackage,
  buildDemoUnifiedCsv,
  parseDocumentaryImportInput,
  type DocumentaryImportPreview,
  type ImportFormat,
} from '../shared/documentaryImportExport';

interface MbImportJsonCsvModalProps {
  open: boolean;
  onClose: () => void;
  defaultScope?: 'scripts' | 'hooks';
  onImported: (result: {
    importedScripts: MBScriptRecord[];
    importedStories: MBStoryRecord[];
    importedHooksCount: number;
  }) => void;
}

const ALL_PILLARS = Object.keys(MB_PILLAR_LABELS) as MBPillar[];

const LAYOUT_LABELS: Record<DocumentaryImportPreview['detectedLayout'], string> = {
  json_single: 'JSON Documentary Package',
  json_batch: 'JSON Multi-Script Batch',
  json_hooks: 'JSON Hooks Collection',
  csv_unified: 'Unified CSV (Meta + Hooks + Scenes)',
  csv_scenes: 'Scene-by-Scene Script CSV',
  csv_hooks: 'Hooks Library CSV',
};

export const MbImportJsonCsvModal: React.FC<MbImportJsonCsvModalProps> = ({
  open,
  onClose,
  defaultScope = 'scripts',
  onImported,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [inputMode, setInputMode] = useState<'upload' | 'paste'>('upload');
  const [formatHint, setFormatHint] = useState<'auto' | ImportFormat>('auto');
  const [fallbackTitle, setFallbackTitle] = useState('');
  const [fallbackEpic, setFallbackEpic] = useState<MBEpic>('crises');
  const [fallbackPillar, setFallbackPillar] = useState<MBPillar>('market_crashes');
  const [fallbackLanguage, setFallbackLanguage] = useState<'hi' | 'hinglish'>('hi');
  const [fallbackAspectRatio, setFallbackAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [saveToStudio, setSaveToStudio] = useState(defaultScope !== 'hooks');
  const [saveToVault, setSaveToVault] = useState(false);
  const [saveHooksToLibrary, setSaveHooksToLibrary] = useState(true);
  const [dragActive, setDragActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const parsedResult = useMemo<{ preview: DocumentaryImportPreview | null; error: string | null }>(() => {
    if (!rawText.trim()) return { preview: null, error: null };
    try {
      const preview = parseDocumentaryImportInput(rawText, {
        formatHint,
        fallbackTitle: fallbackTitle.trim() || undefined,
        fallbackEpic,
        fallbackPillar,
        fallbackLanguage,
        fallbackAspectRatio,
      });
      return { preview, error: null };
    } catch (err) {
      return {
        preview: null,
        error: err instanceof Error ? err.message : 'Unable to parse file content.',
      };
    }
  }, [rawText, formatHint, fallbackTitle, fallbackEpic, fallbackPillar, fallbackLanguage, fallbackAspectRatio]);

  const commitMut = useMutation({
    mutationFn: () =>
      apiFetch<{
        importedScripts: MBScriptRecord[];
        importedStories: MBStoryRecord[];
        importedHooksCount: number;
      }>('/mb/import/commit', {
        method: 'POST',
        body: JSON.stringify({
          rawText,
          formatHint,
          fallbackTitle: fallbackTitle.trim() || undefined,
          fallbackEpic,
          fallbackPillar,
          fallbackLanguage,
          fallbackAspectRatio,
          saveToStudio,
          saveToVault,
          saveHooksToLibrary,
        }),
      }),
    onSuccess: (res) => {
      setErrorMsg(null);
      onImported(res);
      setRawText('');
      setFileName(null);
      onClose();
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Import failed.');
    },
  });

  if (!open) return null;

  const triggerLocalDownload = (name: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  };

  const downloadServerDemo = async (kind: 'json' | 'csv' | 'hooks-csv') => {
    try {
      if (kind === 'json') {
        await downloadAuthenticatedFile('/mb/import/demo/json', 'financial_documentary_multi_story_demo.json');
      } else if (kind === 'csv') {
        await downloadAuthenticatedFile('/mb/import/demo/csv', 'financial_documentary_demo_10min.csv');
      } else {
        await downloadAuthenticatedFile('/mb/import/demo/hooks-csv', 'financial_hooks_demo.csv');
      }
    } catch {
      if (kind === 'json') {
        triggerLocalDownload('financial_documentary_multi_story_demo.json', buildDemoJsonPackage(), 'application/json;charset=utf-8');
      } else if (kind === 'csv') {
        triggerLocalDownload('financial_documentary_demo_10min.csv', buildDemoUnifiedCsv(), 'text/csv;charset=utf-8');
      } else {
        triggerLocalDownload('financial_hooks_demo.csv', buildDemoHooksCsv(), 'text/csv;charset=utf-8');
      }
    }
  };

  const handleFile = async (file: File) => {
    setErrorMsg(null);
    if (file.size > 25 * 1024 * 1024) {
      setErrorMsg('File size exceeds 25 MB limit.');
      return;
    }
    const text = await file.text();
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.json')) setFormatHint('json');
    else if (lower.endsWith('.csv')) setFormatHint('csv');
    else setFormatHint('auto');
    setFileName(file.name);
    setRawText(text);
  };

  const loadSampleIntoPreview = (kind: 'json' | 'csv' | 'hooks-csv') => {
    setErrorMsg(null);
    if (kind === 'json') {
      setFormatHint('json');
      setFileName('financial_documentary_multi_story_demo.json');
      setRawText(buildDemoJsonPackage());
    } else if (kind === 'csv') {
      setFormatHint('csv');
      setFileName('financial_documentary_demo_10min.csv');
      setRawText(buildDemoUnifiedCsv());
    } else {
      setFormatHint('csv');
      setFileName('financial_hooks_demo.csv');
      setRawText(buildDemoHooksCsv());
    }
  };

  const preview = parsedResult.preview;
  const effectiveError = errorMsg || parsedResult.error;
  const hasImportableContent = Boolean(preview && (preview.scripts.length > 0 || preview.standaloneHooks.length > 0));
  const hasDestinationSelected =
    (preview?.scripts.length ? saveToStudio || saveToVault || saveHooksToLibrary : saveHooksToLibrary);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 overflow-y-auto">
      <div className="w-full max-w-4xl bg-white rounded-2xl border border-[#E2E6EC] shadow-2xl overflow-hidden my-4">
        {/* Header */}
        <div className="bg-[#0F172A] text-white px-6 py-4 flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#D4A754]">
              JSON & CSV Production Importer
            </div>
            <h2 className="font-display text-lg font-semibold">
              Upload Scripts, Scenes, Hooks & Metadata — or Download 10-Min Demo
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
            aria-label="Close importer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* 1. Download Demo Templates Strip */}
          <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E6EC] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-[#0F172A]">1. Download Ready-to-Use Demo Templates (Multi-Story Batch)</div>
                <p className="text-[11px] text-[#64748B]">
                  Multi-Story JSON includes 2 full Hindi + Hinglish documentaries inside a <code className="font-mono text-[#0F172A]">"stories"</code> array — add 1, 10, or 100 stories and upload cleanly.
                </p>
              </div>
              <button
                type="button"
                onClick={() => loadSampleIntoPreview(defaultScope === 'hooks' ? 'hooks-csv' : 'json')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFFDF7] border border-[#D4A754]/60 text-[11px] font-semibold text-[#8A6114] hover:bg-[#FEF9E7]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Test Multi-Story Demo in Preview</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => void downloadServerDemo('json')}
                className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-white border border-[#E2E6EC] hover:border-[#0F172A] text-left transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileCode2 className="h-4 w-4 text-[#B8862D] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0F172A] truncate">Demo Multi-Story (.json)</div>
                    <div className="text-[10px] text-[#64748B] truncate">2 Full Stories · Hooks + Scenes</div>
                  </div>
                </div>
                <Download className="h-3.5 w-3.5 text-[#475569] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => void downloadServerDemo('csv')}
                className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-white border border-[#E2E6EC] hover:border-[#0F172A] text-left transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-700 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0F172A] truncate">Demo Script + Hooks (.csv)</div>
                    <div className="text-[10px] text-[#64748B] truncate">Excel / Google Sheets UTF-8 BOM</div>
                  </div>
                </div>
                <Download className="h-3.5 w-3.5 text-[#475569] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => void downloadServerDemo('hooks-csv')}
                className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-white border border-[#E2E6EC] hover:border-[#0F172A] text-left transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileSpreadsheet className="h-4 w-4 text-indigo-700 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0F172A] truncate">Demo Hooks Only (.csv)</div>
                    <div className="text-[10px] text-[#64748B] truncate">6 Moods · Hindi + Hinglish Hooks</div>
                  </div>
                </div>
                <Download className="h-3.5 w-3.5 text-[#475569] shrink-0" />
              </button>
            </div>
          </div>

          {/* 2. Upload or Paste */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#0F172A]">2. Upload File or Paste JSON / CSV</div>
              <div className="inline-flex rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setInputMode('upload')}
                  className={`px-3 py-1 rounded-md font-semibold ${
                    inputMode === 'upload' ? 'bg-[#0F172A] text-white' : 'text-[#475569]'
                  }`}
                >
                  Upload File
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('paste')}
                  className={`px-3 py-1 rounded-md font-semibold ${
                    inputMode === 'paste' ? 'bg-[#0F172A] text-white' : 'text-[#475569]'
                  }`}
                >
                  Paste JSON / CSV
                </button>
              </div>
            </div>

            {inputMode === 'upload' ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleFile(f);
                }}
                className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                  dragActive
                    ? 'border-[#B8862D] bg-[#FFFDF7]'
                    : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#94A3B8]'
                }`}
              >
                <FileUp className="h-7 w-7 text-[#64748B] mx-auto mb-2" />
                <div className="text-xs font-semibold text-[#0F172A]">
                  {fileName ? `Loaded: ${fileName}` : 'Drop your .json or .csv file here'}
                </div>
                <p className="text-[11px] text-[#64748B] mt-1">
                  Supports Multi-Story Batch JSON ({"{\"stories\": [...]}"}), Single Story JSON, Unified CSV, Scene CSV (with optional image_a & image_b), or Hooks CSV (up to 25 MB).
                </p>
                <div className="mt-3 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-semibold hover:bg-[#1E293B]"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#D4A754]" />
                    <span>Choose .JSON or .CSV</span>
                  </button>
                  {rawText && (
                    <button
                      type="button"
                      onClick={() => {
                        setRawText('');
                        setFileName(null);
                        setErrorMsg(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="px-3 py-2 rounded-lg bg-white border border-[#E2E6EC] text-xs font-medium text-[#475569]"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.csv,application/json,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFile(f);
                  }}
                />
              </div>
            ) : (
              <textarea
                value={rawText}
                onChange={(e) => {
                  setFileName(null);
                  setErrorMsg(null);
                  setRawText(e.target.value);
                }}
                rows={7}
                placeholder='Paste JSON (e.g. {"documentary": {...}, "hooks": [...], "scenes": [...]}) or CSV rows here...'
                className="w-full rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3 font-mono text-[11px] text-[#0F172A] focus:outline-none focus:border-[#B8862D]"
              />
            )}
          </div>

          {/* Fallback / Defaults */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <label className="space-y-1">
              <span className="text-[10px] font-semibold text-[#475569]">Format</span>
              <select
                value={formatHint}
                onChange={(e) => setFormatHint(e.target.value as 'auto' | ImportFormat)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                <option value="auto">Auto-detect</option>
                <option value="json">JSON</option>
                <option value="csv">CSV</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold text-[#475569]">Default Language</span>
              <select
                value={fallbackLanguage}
                onChange={(e) => setFallbackLanguage(e.target.value as 'hi' | 'hinglish')}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                <option value="hi">Hindi (Devanagari)</option>
                <option value="hinglish">Hinglish (Roman)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold text-[#475569]">Fallback Series</span>
              <select
                value={fallbackEpic}
                onChange={(e) => setFallbackEpic(e.target.value as MBEpic)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                {(Object.keys(MB_EPIC_LABELS) as MBEpic[]).map((ep) => (
                  <option key={ep} value={ep}>
                    {MB_EPIC_LABELS[ep]}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold text-[#475569]">Fallback Category</span>
              <select
                value={fallbackPillar}
                onChange={(e) => setFallbackPillar(e.target.value as MBPillar)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                {ALL_PILLARS.map((p) => (
                  <option key={p} value={p}>
                    {MB_PILLAR_LABELS[p]}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] font-semibold text-[#475569]">Video Format</span>
              <select
                value={fallbackAspectRatio}
                onChange={(e) => setFallbackAspectRatio(e.target.value as '16:9' | '9:16')}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                <option value="16:9">16:9 YouTube</option>
                <option value="9:16">9:16 Short / Reel</option>
              </select>
            </label>
          </div>

          {/* Validation Error */}
          {effectiveError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
              <span>{effectiveError}</span>
            </div>
          )}

          {/* 3. Live Validation & Preview */}
          {preview && (
            <div className="rounded-xl border border-[#E2E6EC] bg-white p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E6EC] pb-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                  <span className="text-xs font-bold text-[#0F172A]">
                    Validated: {LAYOUT_LABELS[preview.detectedLayout]}
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-[#475569] tabular-nums">
                  {preview.scripts.length} script(s) · {preview.totalWords} words · ~{preview.totalEstimatedMinutes} min
                  {preview.standaloneHooks.length > 0 ? ` · ${preview.standaloneHooks.length} standalone hooks` : ''}
                </div>
              </div>

              {preview.warnings.length > 0 && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-1">
                  {preview.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-700" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {preview.scripts.length > 0 && (
                <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
                  {preview.scripts.map((sc, i) => (
                    <div key={i} className="rounded-lg bg-[#F8FAFC] border border-[#E2E6EC] p-3 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-[#0F172A]">{sc.title}</div>
                        <span className="text-[11px] font-mono text-[#B8862D] tabular-nums">
                          {sc.sceneCount} scenes · {sc.hookCount} hooks · ~{sc.estimatedMinutes} min ({sc.wordCount}w)
                        </span>
                      </div>
                      <div className="text-[11px] text-[#475569]">
                        {MB_EPIC_LABELS[sc.epic]} · {MB_PILLAR_LABELS[sc.pillar]} ·{' '}
                        {sc.language === 'hi' ? 'Hindi Devanagari' : 'Hinglish'} · {sc.aspectRatio}
                      </div>
                      {sc.blueprint.scenes[0] && (
                        <div className="text-[11px] text-[#334155] bg-white rounded border border-[#E2E6EC] px-2.5 py-1.5 line-clamp-2">
                          <span className="font-semibold text-[#0F172A]">Scene 1:</span>{' '}
                          {sc.blueprint.scenes[0].narrationDevanagari || sc.blueprint.scenes[0].narrationLine}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {preview.standaloneHooks.length > 0 && (
                <div className="space-y-1.5 max-h-[160px] overflow-y-auto pr-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                    Standalone Hooks ({preview.standaloneHooks.length})
                  </div>
                  {preview.standaloneHooks.slice(0, 6).map((hk, i) => (
                    <div key={i} className="rounded-lg bg-[#F8FAFC] border border-[#E2E6EC] px-3 py-2 text-[11px]">
                      <span className="font-bold text-[#B8862D]">
                        {MB_HOOK_MOOD_META[hk.mood]?.label || hk.mood}:
                      </span>{' '}
                      <span className="text-[#0F172A]">{hk.spokenDevanagari || hk.spokenHinglish}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Destination Checkboxes */}
              <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-[#E2E6EC] text-xs">
                {preview.scripts.length > 0 && (
                  <>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveToStudio}
                        onChange={(e) => setSaveToStudio(e.target.checked)}
                        className="rounded border-[#CBD5E1]"
                      />
                      <span className="font-medium text-[#0F172A]">Load into Script & Video Studio</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveToVault}
                        onChange={(e) => setSaveToVault(e.target.checked)}
                        className="rounded border-[#CBD5E1]"
                      />
                      <span className="font-medium text-[#0F172A]">Also Save to Documentary Vault</span>
                    </label>
                  </>
                )}
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveHooksToLibrary}
                    onChange={(e) => setSaveHooksToLibrary(e.target.checked)}
                    className="rounded border-[#CBD5E1]"
                  />
                  <span className="font-medium text-[#0F172A]">Import Hooks into Hooks Library</span>
                </label>
              </div>
            </div>
          )}

          {/* Optional title override for minimal Scene CSVs */}
          {preview?.detectedLayout === 'csv_scenes' && (
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-[#475569]">Override Documentary Title (optional)</span>
              <input
                type="text"
                value={fallbackTitle}
                onChange={(e) => setFallbackTitle(e.target.value)}
                placeholder="Enter documentary title if not set inside CSV..."
                className="w-full px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              />
            </label>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-[#F8FAFC] border-t border-[#E2E6EC] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-white border border-[#E2E6EC] text-xs font-semibold text-[#475569] hover:text-[#0F172A]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!hasImportableContent || !hasDestinationSelected || commitMut.isPending}
            onClick={() => commitMut.mutate()}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold disabled:opacity-50"
          >
            {commitMut.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4A754]" />
            ) : (
              <Upload className="h-3.5 w-3.5 text-[#D4A754]" />
            )}
            <span>{commitMut.isPending ? 'Importing...' : 'Import & Save'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
