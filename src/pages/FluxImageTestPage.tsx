import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FlaskConical,
  Image as ImageIcon,
  KeyRound,
  Landmark,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Settings2,
  Sparkles,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { apiFetch, downloadAuthenticatedFile, getAccessToken, refreshSession } from '../services/api';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

type FluxAuthHeaderMode = 'auto' | 'bearer' | 'x_api_key' | 'none';

interface PublicFluxConfig {
  url: string;
  hasApiKey: boolean;
  maskedKeyHint: string;
  authHeaderMode: FluxAuthHeaderMode;
  source: 'database' | 'env' | 'default';
}

interface FluxProbeResult {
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

interface FluxGeneratedImage {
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

const SAMPLE_PROMPTS = [
  {
    label: 'Wall Street Dawn',
    prompt:
      'Editorial documentary photography of Wall Street trading floor at golden dawn, dramatic rim lighting through high windows, warm bullion bronze shadows, Leica 35mm film grain',
  },
  {
    label: 'Dalal Street Archive',
    prompt:
      'Dramatic architectural photograph of historic Bombay Stock Exchange limestone facade in twilight rain, warm amber streetlamp glow, high-contrast documentary cinematography',
  },
  {
    label: 'Gold Reserve Vault',
    prompt:
      'Cinematic wide angle inside an underground central bank bullion vault, stacked gold bars illuminated by low directional tungsten spotlight, atmospheric dust motes, deep obsidian shadows',
  },
];

const SIZE_PRESETS = [
  { label: '1024 × 1024 (Square)', width: 1024, height: 1024 },
  { label: '1280 × 720 (YouTube 16:9)', width: 1280, height: 720 },
  { label: '720 × 1280 (Short 9:16)', width: 720, height: 1280 },
  { label: '768 × 768 (Fast Test)', width: 768, height: 768 },
];

const STYLE_PRESETS = [
  'None (raw prompt)',
  'Cinematic 35mm film',
  'Hyperrealistic studio portrait',
  'Editorial fashion',
  'Cyberpunk neon',
  '90s retro cel anime',
  'Dark fantasy gothic',
];

const SAMPLERS = ['euler', 'dpmpp_2m', 'heun', 'ddim', 'uni_pc'] as const;
const SCHEDULERS = ['simple', 'karras', 'exponential', 'sgm_uniform', 'normal', 'beta'] as const;

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const ProtectedFluxPng: React.FC<{
  imageId: number;
  alt: string;
  className?: string;
}> = ({ imageId, alt, className = '' }) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    const controller = new AbortController();

    const loadPng = async (allowRetry = true): Promise<void> => {
      setFailed(false);
      const token = getAccessToken();
      const headers = new Headers();
      headers.set('X-Requested-With', 'DashamargStudio');
      if (token) headers.set('Authorization', `Bearer ${token}`);

      try {
        const res = await fetch(`${API_BASE}/flux-test/images/${imageId}/png`, {
          credentials: 'include',
          headers,
          signal: controller.signal,
        });
        if (res.status === 401 && allowRetry) {
          const refreshed = await refreshSession();
          if (refreshed && active) {
            await loadPng(false);
            return;
          }
        }
        if (!res.ok) throw new Error('Image load failed');
        const blob = await res.blob();
        objectUrl = URL.createObjectURL(blob);
        if (active) setBlobUrl(objectUrl);
      } catch {
        if (active && !controller.signal.aborted) setFailed(true);
      }
    };

    void loadPng();
    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [imageId]);

  if (failed) {
    return (
      <div className={`flex flex-col items-center justify-center bg-[#0F172A] text-slate-300 p-6 ${className}`}>
        <ImageIcon className="h-7 w-7 text-[#D4A754] mb-2" />
        <span className="text-xs text-center">PNG unavailable on disk</span>
      </div>
    );
  }

  if (!blobUrl) {
    return (
      <div className={`flex items-center justify-center bg-slate-900/90 text-slate-300 ${className}`}>
        <Loader2 className="h-5 w-5 animate-spin text-[#D4A754]" />
      </div>
    );
  }

  return <img src={blobUrl} alt={alt} referrerPolicy="no-referrer" className={className} />;
};

export const FluxImageTestPage: React.FC = () => {
  const queryClient = useQueryClient();

  // Prompt & FLUX.3 Klein generation controls
  const [prompt, setPrompt] = useState(SAMPLE_PROMPTS[0].prompt);
  const [negativePrompt, setNegativePrompt] = useState('');
  const [width, setWidth] = useState(1024);
  const [height, setHeight] = useState(1024);
  const [steps, setSteps] = useState(16);
  const [cfg, setCfg] = useState(1);
  const [sampler, setSampler] = useState<(typeof SAMPLERS)[number]>('euler');
  const [scheduler, setScheduler] = useState<(typeof SCHEDULERS)[number]>('simple');
  const [denoise, setDenoise] = useState(1);
  const [seed, setSeed] = useState(-1);
  const [stylePreset, setStylePreset] = useState('None (raw prompt)');

  // API Configuration & Key state (secret key is never returned by server)
  const [showConfigPanel, setShowConfigPanel] = useState(false);
  const [apiUrlInput, setApiUrlInput] = useState('https://405a280c8edbff5e1e.gradio.live');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [authHeaderMode, setAuthHeaderMode] = useState<FluxAuthHeaderMode>('auto');
  const [probeResult, setProbeResult] = useState<FluxProbeResult | null>(null);

  // Selected image & elapsed timer
  const [selectedImage, setSelectedImage] = useState<FluxGeneratedImage | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const flash = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice((prev) => (prev?.text === text ? null : prev)), 6000);
  };

  const { data: configData } = useQuery({
    queryKey: ['flux-test-config'],
    queryFn: () => apiFetch<{ config: PublicFluxConfig }>('/flux-test/config'),
  });

  const { data: imagesData, isLoading: imagesLoading } = useQuery({
    queryKey: ['flux-test-images'],
    queryFn: () => apiFetch<{ images: FluxGeneratedImage[] }>('/flux-test/images?limit=24'),
  });

  const images = imagesData?.images || [];
  const activeConfig = configData?.config;

  useEffect(() => {
    if (activeConfig?.url) {
      setApiUrlInput(activeConfig.url);
      setAuthHeaderMode(activeConfig.authHeaderMode);
    }
  }, [activeConfig?.url, activeConfig?.authHeaderMode]);

  useEffect(() => {
    if (!selectedImage && images.length > 0) {
      setSelectedImage(images[0]);
    }
  }, [selectedImage, images]);

  const generateMut = useMutation({
    mutationFn: () =>
      apiFetch<{ image: FluxGeneratedImage }>('/flux-test/generate', {
        method: 'POST',
        timeoutMs: 210_000,
        body: JSON.stringify({
          prompt: prompt.trim(),
          negativePrompt: negativePrompt.trim(),
          width,
          height,
          steps,
          cfg,
          sampler,
          scheduler,
          denoise,
          seed,
          stylePreset,
        }),
      }),
    onSuccess: (res) => {
      setSelectedImage(res.image);
      queryClient.invalidateQueries({ queryKey: ['flux-test-images'] });
      flash(
        'ok',
        `PNG generated on Kaggle GPU (${res.image.width}×${res.image.height}, ${(res.image.durationMs / 1000).toFixed(1)}s) and saved locally.`
      );
    },
    onError: (err) => {
      flash('err', err instanceof Error ? err.message : 'FLUX.3 Klein generation failed.');
    },
  });

  useEffect(() => {
    if (!generateMut.isPending) {
      setElapsedSec(0);
      return;
    }
    const started = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec((Date.now() - started) / 1000);
    }, 200);
    return () => window.clearInterval(id);
  }, [generateMut.isPending]);

  const probeMut = useMutation({
    mutationFn: () =>
      apiFetch<{ probe: FluxProbeResult }>('/flux-test/probe', {
        method: 'POST',
        body: JSON.stringify({
          url: apiUrlInput.trim() || undefined,
          apiKey: apiKeyInput.trim() || undefined,
          authHeaderMode,
        }),
      }),
    onSuccess: (res) => {
      setProbeResult(res.probe);
      flash(res.probe.ok ? 'ok' : 'err', res.probe.statusText);
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Connection test failed.'),
  });

  const saveConfigMut = useMutation({
    mutationFn: (clearKey: boolean) =>
      apiFetch<{ config: PublicFluxConfig }>('/flux-test/config', {
        method: 'PUT',
        body: JSON.stringify({
          url: apiUrlInput.trim(),
          apiKey: clearKey ? undefined : apiKeyInput.trim() || undefined,
          clearApiKey: clearKey,
          authHeaderMode,
        }),
      }),
    onSuccess: (res) => {
      setApiKeyInput('');
      queryClient.invalidateQueries({ queryKey: ['flux-test-config'] });
      flash('ok', `Saved FLUX.3 Klein API settings (${res.config.url}).`);
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Could not save API settings.'),
  });

  const addToVaultMut = useMutation({
    mutationFn: (image: FluxGeneratedImage) =>
      apiFetch<{ asset: { id: number; title: string } }>(`/flux-test/images/${image.id}/add-to-vault`, {
        method: 'POST',
        body: JSON.stringify({
          title: image.prompt.slice(0, 75),
          epic: 'empires',
        }),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['mb-assets'] });
      queryClient.invalidateQueries({ queryKey: ['mb-overview'] });
      flash('ok', `Saved "${res.asset.title}" into Financial Documentary Visual Vault.`);
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Could not save to Visual Vault.'),
  });

  const deleteImageMut = useMutation({
    mutationFn: (id: number) => apiFetch(`/flux-test/images/${id}`, { method: 'DELETE' }),
    onSuccess: (_res, deletedId) => {
      queryClient.invalidateQueries({ queryKey: ['flux-test-images'] });
      if (selectedImage?.id === deletedId) {
        setSelectedImage(images.find((img) => img.id !== deletedId) || null);
      }
      flash('ok', 'Generated PNG removed.');
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Failed to delete PNG.'),
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="bg-[#0F172A] text-white rounded-xl border border-slate-800 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 text-xs font-medium text-[#D4A754]">
            <FlaskConical className="h-3.5 w-3.5" />
            <span>Test Image Lab · FLUX.3 Klein</span>
          </div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
            Kaggle GPU Image Generation Test
          </h1>
          <p className="text-xs text-slate-300 max-w-2xl">
            Send prompts directly to your remote Kaggle Gradio API, generate images on GPU, display the live output,
            and store PNG files locally on the server.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={probeMut.isPending}
            onClick={() => probeMut.mutate()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {probeMut.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4A754]" />
            ) : (
              <Wifi className="h-3.5 w-3.5 text-[#D4A754]" />
            )}
            <span>Test Connection</span>
          </button>

          <button
            type="button"
            onClick={() => setShowConfigPanel((prev) => !prev)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#B8862D] hover:bg-[#D4A754] text-[#090D16] text-xs font-bold transition-colors whitespace-nowrap"
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>{showConfigPanel ? 'Hide API Config' : 'API Configuration'}</span>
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
          <span className="inline-flex items-center gap-2">
            {notice.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-red-700 shrink-0" />
            )}
            <span>{notice.text}</span>
          </span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Connection Probe Banner */}
      {probeResult && (
        <div
          className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
            probeResult.ok
              ? 'bg-white border-emerald-200 text-[#0F172A]'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            {probeResult.ok ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-red-700 shrink-0" />
            )}
            <span className="font-semibold">{probeResult.statusText}</span>
            <span className="text-[#64748B]" aria-hidden="true">·</span>
            <span className="font-mono text-[#475569] tabular-nums">{probeResult.latencyMs} ms</span>
            {probeResult.endpoints.length > 0 && (
              <>
                <span className="text-[#64748B]" aria-hidden="true">·</span>
                <span className="text-[#475569]">
                  Routes: {probeResult.endpoints.slice(0, 4).join(', ')}
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => setProbeResult(null)}
            className="text-[#64748B] hover:text-[#0F172A]"
            aria-label="Close connection probe result"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Collapsible API Configuration & Secure Key Storage */}
      {showConfigPanel && (
        <section className="bg-white rounded-xl border border-[#E2E6EC] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E6EC] pb-3">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">Kaggle Gradio API & Key Settings</h2>
              <p className="text-xs text-[#64748B]">
                API keys are encrypted at rest on the server and never exposed back to the browser.
              </p>
            </div>
            <div className="text-xs text-[#475569] tabular-nums">
              <span>Source: {activeConfig?.source || 'default'}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>Key status: {activeConfig?.hasApiKey ? `Saved (${activeConfig.maskedKeyHint})` : 'Not required / unset'}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <label className="md:col-span-5 space-y-1">
              <span className="text-xs font-medium text-[#475569]">Gradio Public Endpoint URL</span>
              <input
                type="url"
                value={apiUrlInput}
                onChange={(e) => setApiUrlInput(e.target.value)}
                placeholder="https://405a280c8edbff5e1e.gradio.live"
                className="w-full px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-mono text-[#0F172A] focus:outline-none focus:border-[#B8862D]"
              />
            </label>

            <label className="md:col-span-4 space-y-1">
              <span className="text-xs font-medium text-[#475569] inline-flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-[#B8862D]" />
                <span>API Key (Optional Server Secret)</span>
              </span>
              <div className="relative">
                <input
                  type={showApiKey ? 'text' : 'password'}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={activeConfig?.hasApiKey ? `Saved (${activeConfig.maskedKeyHint}) — enter to replace` : 'Enter Bearer / Gradio token'}
                  autoComplete="new-password"
                  className="w-full pl-3 pr-9 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-mono text-[#0F172A] focus:outline-none focus:border-[#B8862D]"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A]"
                  aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                >
                  {showApiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </label>

            <label className="md:col-span-3 space-y-1">
              <span className="text-xs font-medium text-[#475569]">Auth Header Format</span>
              <select
                value={authHeaderMode}
                onChange={(e) => setAuthHeaderMode(e.target.value as FluxAuthHeaderMode)}
                className="w-full px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                <option value="auto">Auto (Bearer + X-API-Key)</option>
                <option value="bearer">Authorization: Bearer</option>
                <option value="x_api_key">X-API-Key</option>
                <option value="none">No Auth Header</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs text-[#64748B]">
              Also supports environment variables <span className="font-mono">FLUX_KLEIN_API_URL</span> and{' '}
              <span className="font-mono">FLUX_KLEIN_API_KEY</span>.
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeConfig?.hasApiKey && (
                <button
                  type="button"
                  disabled={saveConfigMut.isPending}
                  onClick={() => saveConfigMut.mutate(true)}
                  className="px-3 py-2 rounded-lg bg-white border border-red-200 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
                >
                  Clear Saved Key
                </button>
              )}
              <button
                type="button"
                disabled={saveConfigMut.isPending || !apiUrlInput.trim()}
                onClick={() => saveConfigMut.mutate(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold disabled:opacity-60"
              >
                {saveConfigMut.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4A754]" />
                ) : (
                  <Save className="h-3.5 w-3.5 text-[#D4A754]" />
                )}
                <span>Save API Config</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Main 2-Column Studio Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Prompt & Generation Parameters */}
        <section className="xl:col-span-5 bg-white rounded-xl border border-[#E2E6EC] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E6EC] pb-3">
            <h2 className="text-sm font-semibold text-[#0F172A]">Prompt & Inference Parameters</h2>
            <span className="text-xs text-[#64748B] font-mono truncate max-w-[230px]" title={activeConfig?.url}>
              {activeConfig?.url?.replace(/^https?:\/\//, '') || '405a280c8edbff5e1e.gradio.live'}
            </span>
          </div>

          {/* Quick Sample Prompts */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[#475569]">Sample Prompts</span>
            <div className="flex flex-wrap gap-1.5">
              {SAMPLE_PROMPTS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => setPrompt(sample.prompt)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] hover:bg-[#E2E6EC] border border-[#E2E6EC] text-xs font-medium text-[#0F172A] transition-colors whitespace-nowrap"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>

          {/* Prompt */}
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#475569]">Image Prompt</span>
            <textarea
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe the scene, subject, lighting, camera lens, and mood..."
              className="w-full rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] p-3 text-xs text-[#0F172A] leading-relaxed focus:outline-none focus:border-[#B8862D]"
            />
          </label>

          {/* Negative Prompt */}
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#475569]">Negative Prompt (Optional)</span>
            <input
              type="text"
              value={negativePrompt}
              onChange={(e) => setNegativePrompt(e.target.value)}
              placeholder="blurry, distorted text, watermark, extra fingers"
              className="w-full px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A] focus:outline-none focus:border-[#B8862D]"
            />
          </label>

          {/* Dimensions & Style */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-medium text-[#475569]">Aspect / Resolution</span>
              <select
                value={
                  SIZE_PRESETS.some((p) => p.width === width && p.height === height)
                    ? `${width}x${height}`
                    : 'custom'
                }
                onChange={(e) => {
                  const found = SIZE_PRESETS.find((p) => `${p.width}x${p.height}` === e.target.value);
                  if (found) {
                    setWidth(found.width);
                    setHeight(found.height);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                {SIZE_PRESETS.map((p) => (
                  <option key={p.label} value={`${p.width}x${p.height}`}>
                    {p.label}
                  </option>
                ))}
                <option value="custom">Custom ({width} × {height})</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-xs font-medium text-[#475569]">Style Preset</span>
              <select
                value={stylePreset}
                onChange={(e) => setStylePreset(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                {STYLE_PRESETS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Numeric Fine Controls */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <label className="space-y-1">
              <span className="text-xs font-medium text-[#475569]">Width</span>
              <input
                type="number"
                min={256}
                max={1536}
                step={64}
                value={width}
                onChange={(e) => setWidth(Number(e.target.value) || 1024)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-mono tabular-nums text-[#0F172A]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-[#475569]">Height</span>
              <input
                type="number"
                min={256}
                max={1536}
                step={64}
                value={height}
                onChange={(e) => setHeight(Number(e.target.value) || 1024)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-mono tabular-nums text-[#0F172A]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-[#475569]">Steps</span>
              <input
                type="number"
                min={1}
                max={50}
                value={steps}
                onChange={(e) => setSteps(Math.max(1, Math.min(50, Number(e.target.value) || 16)))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-mono tabular-nums text-[#0F172A]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-[#475569]">CFG</span>
              <input
                type="number"
                min={0.5}
                max={20}
                step={0.5}
                value={cfg}
                onChange={(e) => setCfg(Math.max(0.5, Math.min(20, Number(e.target.value) || 1)))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-mono tabular-nums text-[#0F172A]"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <label className="space-y-1">
              <span className="text-xs font-medium text-[#475569]">Sampler</span>
              <select
                value={sampler}
                onChange={(e) => setSampler(e.target.value as (typeof SAMPLERS)[number])}
                className="w-full px-2 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                {SAMPLERS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-xs font-medium text-[#475569]">Scheduler</span>
              <select
                value={scheduler}
                onChange={(e) => setScheduler(e.target.value as (typeof SCHEDULERS)[number])}
                className="w-full px-2 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                {SCHEDULERS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-xs font-medium text-[#475569]">Denoise</span>
              <input
                type="number"
                min={0.05}
                max={1}
                step={0.05}
                value={denoise}
                onChange={(e) => setDenoise(Math.max(0.05, Math.min(1, Number(e.target.value) || 1)))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-mono tabular-nums text-[#0F172A]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-medium text-[#475569]">Seed (-1 rnd)</span>
              <input
                type="number"
                min={-1}
                value={seed}
                onChange={(e) => setSeed(Number.isFinite(Number(e.target.value)) ? Number(e.target.value) : -1)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs font-mono tabular-nums text-[#0F172A]"
              />
            </label>
          </div>

          <button
            type="button"
            disabled={generateMut.isPending || prompt.trim().length < 3}
            onClick={() => generateMut.mutate()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold transition-colors disabled:opacity-55"
          >
            {generateMut.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-[#D4A754]" />
                <span className="tabular-nums">Generating on Kaggle GPU ({elapsedSec.toFixed(1)}s)...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4 text-[#D4A754]" />
                <span>Generate PNG on Kaggle GPU</span>
              </>
            )}
          </button>

          {generateMut.isError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />
              <span>
                {generateMut.error instanceof Error
                  ? generateMut.error.message
                  : 'Failed to generate image from Kaggle Gradio API.'}
              </span>
            </div>
          )}
        </section>

        {/* Right: Active PNG Preview & Saved History */}
        <section className="xl:col-span-7 space-y-5">
          {/* Active Output Viewer */}
          <div className="bg-white rounded-xl border border-[#E2E6EC] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E6EC] pb-3">
              <h2 className="text-sm font-semibold text-[#0F172A]">Generated PNG Output</h2>
              {selectedImage && !generateMut.isPending && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadAuthenticatedFile(
                        `/flux-test/images/${selectedImage.id}/png?download=1`,
                        `${selectedImage.imageKey}.png`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5 text-[#D4A754]" />
                    <span>Download PNG</span>
                  </button>

                  <button
                    type="button"
                    disabled={addToVaultMut.isPending}
                    onClick={() => addToVaultMut.mutate(selectedImage)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#B8862D] hover:bg-[#D4A754] text-[#090D16] text-xs font-bold whitespace-nowrap disabled:opacity-60"
                  >
                    {addToVaultMut.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Landmark className="h-3.5 w-3.5" />
                    )}
                    <span>Save to Visual Vault</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPrompt(selectedImage.prompt);
                      setNegativePrompt(selectedImage.negativePrompt || '');
                      setWidth(selectedImage.width);
                      setHeight(selectedImage.height);
                      setSteps(selectedImage.steps);
                      setCfg(selectedImage.cfg);
                      if (SAMPLERS.includes(selectedImage.sampler as (typeof SAMPLERS)[number])) {
                        setSampler(selectedImage.sampler as (typeof SAMPLERS)[number]);
                      }
                      if (SCHEDULERS.includes(selectedImage.scheduler as (typeof SCHEDULERS)[number])) {
                        setScheduler(selectedImage.scheduler as (typeof SCHEDULERS)[number]);
                      }
                      setSeed(selectedImage.seed);
                      setStylePreset(selectedImage.stylePreset || 'None (raw prompt)');
                      flash('ok', 'Loaded parameters back into prompt form.');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F6F7F9] hover:bg-[#E2E6EC] border border-[#E2E6EC] text-xs font-medium text-[#0F172A] whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reuse</span>
                  </button>
                </div>
              )}
            </div>

            {generateMut.isPending ? (
              <div
                className="w-full rounded-xl bg-[#0F172A] border border-slate-800 flex flex-col items-center justify-center p-12 text-center space-y-3"
                style={{ minHeight: '360px' }}
              >
                <Loader2 className="h-8 w-8 animate-spin text-[#D4A754]" />
                <div className="text-sm font-semibold text-white">Running FLUX.3 Klein on Kaggle GPU</div>
                <p className="text-xs text-slate-300 max-w-md tabular-nums">
                  Streaming Gradio job & saving lossless PNG locally · Elapsed: {elapsedSec.toFixed(1)}s
                </p>
              </div>
            ) : selectedImage ? (
              <div className="space-y-3">
                <div className="rounded-xl overflow-hidden bg-[#0F172A] border border-[#E2E6EC] flex items-center justify-center max-h-[520px]">
                  <ProtectedFluxPng
                    imageId={selectedImage.id}
                    alt={selectedImage.prompt}
                    className="max-h-[520px] w-auto max-w-full object-contain"
                  />
                </div>

                {/* Unboxed tabular metadata strip */}
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#475569] tabular-nums">
                  <span className="font-semibold text-[#0F172A]">
                    {selectedImage.width} × {selectedImage.height} px
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>PNG ({formatBytes(selectedImage.fileSizeBytes)})</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedImage.steps} steps</span>
                  <span aria-hidden="true">·</span>
                  <span>CFG {selectedImage.cfg}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {selectedImage.sampler} / {selectedImage.scheduler}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Seed: {selectedImage.resolvedSeed || selectedImage.seed}</span>
                  <span aria-hidden="true">·</span>
                  <span>{(selectedImage.durationMs / 1000).toFixed(1)}s GPU</span>
                </div>

                <p className="text-xs text-[#334155] leading-relaxed bg-[#F8FAFC] border border-[#E2E6EC] rounded-lg p-3">
                  {selectedImage.prompt}
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-12 text-center space-y-2.5">
                <ImageIcon className="h-8 w-8 text-[#94A3B8] mx-auto" />
                <div className="text-sm font-semibold text-[#0F172A]">No Generated PNG Selected</div>
                <p className="text-xs text-[#64748B] max-w-md mx-auto">
                  Enter a prompt on the left and click Generate PNG on Kaggle GPU to receive and inspect the saved PNG here.
                </p>
              </div>
            )}
          </div>

          {/* Saved PNG History */}
          <div className="bg-white rounded-xl border border-[#E2E6EC] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#0F172A] tabular-nums">
                Saved PNG Gallery ({images.length})
              </h2>
              <button
                type="button"
                onClick={() => queryClient.invalidateQueries({ queryKey: ['flux-test-images'] })}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#475569] hover:text-[#0F172A]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Refresh</span>
              </button>
            </div>

            {imagesLoading ? (
              <div className="py-10 flex justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-[#B8862D]" />
              </div>
            ) : images.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#64748B]">
                Generated PNGs are saved automatically on the server and will appear here.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {images.map((item) => {
                  const active = selectedImage?.id === item.id;
                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedImage(item)}
                      className={`group rounded-lg border overflow-hidden cursor-pointer transition-colors ${
                        active ? 'border-[#B8862D] bg-[#FFFDF7]' : 'border-[#E2E6EC] bg-white hover:border-slate-400'
                      }`}
                    >
                      <div className="aspect-square bg-[#0F172A] relative overflow-hidden">
                        <ProtectedFluxPng
                          imageId={item.id}
                          alt={item.prompt}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteImageMut.mutate(item.id);
                          }}
                          className="absolute top-2 right-2 p-1.5 rounded-md bg-slate-950/75 hover:bg-red-700 text-white opacity-90 group-hover:opacity-100"
                          aria-label={`Delete generated PNG ${item.id}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="p-2.5 space-y-1">
                        <div className="text-[11px] font-mono text-[#64748B] tabular-nums">
                          {item.width}×{item.height} · {formatBytes(item.fileSizeBytes)}
                        </div>
                        <div className="text-xs font-medium text-[#0F172A] line-clamp-1">{item.prompt}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
