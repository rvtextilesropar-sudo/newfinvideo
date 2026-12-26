import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import {
  MB_BRAND_DEFAULTS,
  MB_CROP_PRESETS,
  MB_EPIC_LABELS,
  MB_MOOD_THEMES,
  MB_PILLAR_LABELS,
  type MBCropPreset,
  type MBScriptBlueprint,
  type MBVisualAssetRecord,
} from '../shared/mbRahasyaTypes';

interface MbRahasyaPreviewProps {
  blueprint: MBScriptBlueprint;
  assets: MBVisualAssetRecord[];
  activeSceneIndex: number;
  onSceneChange: (index: number) => void;
  aspectRatio?: '16:9' | '9:16';
  brandWordmark?: string;
  brandHandle?: string;
}

const MOTION_TRANSFORM: Record<string, { from: string; to: string }> = {
  zoom_in_punch: { from: 'scale(1.0)', to: 'scale(1.16)' },
  slow_push: { from: 'scale(1.0)', to: 'scale(1.09)' },
  pull_out_reveal: { from: 'scale(1.15)', to: 'scale(1.0)' },
  pan_left: { from: 'scale(1.12) translateX(4%)', to: 'scale(1.12) translateX(-4%)' },
  pan_right: { from: 'scale(1.12) translateX(-4%)', to: 'scale(1.12) translateX(4%)' },
  drift_up: { from: 'scale(1.1) translateY(3%)', to: 'scale(1.1) translateY(-3%)' },
};

export const MbRahasyaPreview: React.FC<MbRahasyaPreviewProps> = ({
  blueprint,
  assets,
  activeSceneIndex,
  onSceneChange,
  aspectRatio = '16:9',
  brandWordmark = MB_BRAND_DEFAULTS.wordmark,
  brandHandle = MB_BRAND_DEFAULTS.handle,
}) => {
  const isLandscape = aspectRatio !== '9:16';
  const [playing, setPlaying] = useState(false);
  const [animActive, setAnimActive] = useState(false);
  const timerRef = useRef<number | null>(null);

  const scenes = blueprint.scenes || [];
  const safeIdx = Math.max(0, Math.min(scenes.length - 1, activeSceneIndex));
  const scene = scenes[safeIdx];

  const theme = useMemo(
    () =>
      MB_MOOD_THEMES[scene?.moodTheme || blueprint.themeId] ||
      MB_MOOD_THEMES[blueprint.themeId] ||
      MB_MOOD_THEMES.wallstreet_obsidian,
    [scene?.moodTheme, blueprint.themeId]
  );

  const matchedAsset = useMemo(() => {
    if (!scene) return assets[0];
    return (
      assets.find((a) => scene.imageAssetId && a.id === scene.imageAssetId) ||
      assets.find((a) => scene.imageAssetKey && a.assetKey === scene.imageAssetKey) ||
      assets[0]
    );
  }, [scene, assets]);

  const secondaryAsset = useMemo(() => {
    if (!scene) return null;
    const found =
      assets.find((a) => scene.secondaryImageAssetId && a.id === scene.secondaryImageAssetId) ||
      assets.find((a) => scene.secondaryImageAssetKey && a.assetKey === scene.secondaryImageAssetKey) ||
      null;
    if (!found || (matchedAsset && found.id === matchedAsset.id)) return null;
    return found;
  }, [scene, assets, matchedAsset]);

  const [showSecondShot, setShowSecondShot] = useState(false);
  useEffect(() => {
    setShowSecondShot(false);
    if (!playing || !secondaryAsset || !scene || (scene.durationSec || 6) < 3.6) return;
    const halfMs = Math.max(1500, Math.min(6000, ((scene.durationSec || 6) * 1000) / 2));
    const midTimer = window.setTimeout(() => setShowSecondShot(true), halfMs);
    return () => window.clearTimeout(midTimer);
  }, [safeIdx, playing, secondaryAsset, scene]);

  const activeVisual = showSecondShot && secondaryAsset ? secondaryAsset : matchedAsset;
  const activeCropKey = (
    showSecondShot && secondaryAsset ? scene?.secondaryCropPreset || scene?.cropPreset : scene?.cropPreset
  ) || 'full';
  const cropSpec = MB_CROP_PRESETS[activeCropKey as MBCropPreset] || MB_CROP_PRESETS.full;
  const activeHook = blueprint.hooks?.[blueprint.selectedHookIndex];
  const captionText =
    safeIdx === 0 && activeHook?.onScreenText
      ? activeHook.onScreenText
      : scene?.onScreenCaption || scene?.narrationLine || '';
  const highlightSet = useMemo(() => {
    const words =
      safeIdx === 0 && activeHook?.highlightWords?.length
        ? activeHook.highlightWords
        : scene?.captionHighlightWords || [];
    return new Set(words.map((w) => w.replace(/[^\p{L}\p{M}\p{N}]/gu, '').toLowerCase()).filter(Boolean));
  }, [safeIdx, activeHook, scene]);

  // Trigger smooth CSS Ken Burns transition whenever scene or shot changes
  useEffect(() => {
    setAnimActive(false);
    const raf = window.requestAnimationFrame(() => {
      setAnimActive(true);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [safeIdx, playing, showSecondShot]);

  // Auto-advance scenes while playing
  useEffect(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    if (!playing || !scene) return;
    const ms = Math.max(2500, Math.min(12000, (scene.durationSec || 6) * 1000));
    timerRef.current = window.setTimeout(() => {
      if (safeIdx < scenes.length - 1) {
        onSceneChange(safeIdx + 1);
      } else {
        setPlaying(false);
      }
    }, ms);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [playing, safeIdx, scene, scenes.length, onSceneChange]);

  if (!scene) {
    return (
      <div
        className={`${isLandscape ? 'aspect-video w-full' : 'aspect-[9/16] max-w-[320px]'} mx-auto rounded-xl bg-[#0F172A] border border-slate-700 flex items-center justify-center text-xs text-slate-300`}
      >
        Select a documentary or generate a script to preview
      </div>
    );
  }

  const motion = MOTION_TRANSFORM[scene.cameraMotion] || MOTION_TRANSFORM.slow_push;
  const durationSec = Math.max(3, scene.durationSec || 6);
  const progressPct = ((safeIdx + 1) / Math.max(1, scenes.length)) * 100;
  const objectPos = `${Math.round(cropSpec.gravityX * 100)}% ${Math.round(cropSpec.gravityY * 100)}%`;

  return (
    <div className="space-y-3">
      {/* Live Animated Documentary Frame */}
      <div
        className={`relative ${isLandscape ? 'aspect-video w-full' : 'aspect-[9/16] w-full max-w-[320px]'} mx-auto rounded-xl overflow-hidden shadow-lg border border-[#B8862D]/40 select-none`}
        style={{ backgroundColor: theme.primaryColor }}
      >
        {activeVisual && (
          <img
            key={`${activeVisual.id}-${safeIdx}-${activeCropKey}-${showSecondShot ? 'B' : 'A'}`}
            src={activeVisual.imageUrl}
            alt={activeVisual.title}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
            style={{
              objectPosition: objectPos,
              transform: `${animActive ? motion.to : motion.from} scale(${Math.min(1.26, cropSpec.zoom)})`,
              transition: animActive ? `transform ${durationSec}s cubic-bezier(0.42, 0, 0.58, 1)` : 'none',
            }}
          />
        )}

        {/* Mood Tint Overlay */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundColor: `rgba(${theme.tintRgb.r}, ${theme.tintRgb.g}, ${theme.tintRgb.b}, ${theme.tintAlpha})`,
          }}
        />

        {/* Top & Bottom Gradients for Crisp Contrast */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `linear-gradient(180deg, ${theme.overlayTopRgba} 0%, rgba(0,0,0,0) 20%, rgba(0,0,0,0) 48%, ${theme.overlayBottomRgba} 100%)`,
          }}
        />

        {/* Tight Editorial Top Brand + Chapter Pill */}
        <div className="absolute top-3 left-3.5 right-3.5 flex items-center justify-between gap-2 z-10">
          <div
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border backdrop-blur-sm"
            style={{
              backgroundColor: 'rgba(8,6,5,0.64)',
              borderColor: `${theme.accentColor}88`,
            }}
          >
            <span className="h-2.5 w-0.5 rounded-full" style={{ backgroundColor: theme.highlightColor }} />
            <span className="font-display text-[10px] font-bold tracking-[0.14em] text-[#FFF8EA]">
              {brandWordmark}
            </span>
          </div>
          <div
            className="px-2 py-1 rounded-md text-[8px] font-bold tracking-widest uppercase border"
            style={{
              backgroundColor: 'rgba(8,6,5,0.56)',
              borderColor: `${theme.highlightColor}55`,
              color: theme.highlightColor,
            }}
          >
            {scene.hookShift ? 'HOOK SHIFT' : `CH ${safeIdx + 1}/${scenes.length}`}
          </div>
        </div>

        {/* Epic / Source Subtitle */}
        <div
          className="absolute top-11 left-3.5 px-2 py-0.5 rounded bg-black/55 text-[8px] font-semibold tracking-[0.1em] uppercase z-10 text-[#F3E6CC]/95"
        >
          {MB_EPIC_LABELS[blueprint.epic]} · {MB_PILLAR_LABELS[blueprint.pillar]}
        </div>

        {/* Kinetic Documentary Caption */}
        <div className={`absolute ${isLandscape ? 'left-6 right-6 bottom-8' : 'left-5 right-6 bottom-[23%]'} text-center z-10`}>
          <div className="inline-block px-3.5 py-2 rounded-lg bg-[#07090F]/75 border border-white/10">
            <p
              className={`${isLandscape ? 'text-[13px]' : 'text-[17px]'} leading-[1.3] font-bold tracking-tight`}
              style={{
                textShadow: '0 2px 8px rgba(0,0,0,0.9)',
              }}
            >
              {captionText.split(/\s+/).map((word, wi) => {
                const clean = word.replace(/[^\p{L}\p{M}\p{N}]/gu, '').toLowerCase();
                const isHl = clean && highlightSet.has(clean);
                return (
                  <span
                    key={`${wi}-${word}`}
                    style={{ color: isHl ? theme.highlightColor : theme.textColor }}
                  >
                    {word}{' '}
                  </span>
                );
              })}
            </p>
          </div>
        </div>

        {/* Footer Handle & Progress Bar */}
        <div className="absolute left-4 right-4 bottom-2.5 z-10 space-y-1">
          <div className={`${isLandscape ? 'text-right' : 'text-center'} text-[8px] font-semibold tracking-[0.14em] text-[#F8F5EE]/75`}>
            {brandHandle}
          </div>
          <div className="h-0.5 w-full rounded-full bg-white/20 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${progressPct}%`, backgroundColor: theme.highlightColor }}
            />
          </div>
        </div>
      </div>

      {/* Preview Controls */}
      <div className="flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => onSceneChange(Math.max(0, safeIdx - 1))}
          disabled={safeIdx === 0}
          className="p-2 rounded-lg bg-white border border-[#C6A45B]/40 text-[#1C1915] hover:bg-[#EFE9DC] disabled:opacity-40"
          aria-label="Previous scene"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            if (!playing && safeIdx === scenes.length - 1) onSceneChange(0);
            setPlaying((p) => !p);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D99B32] hover:bg-[#C6A45B] text-[#1C1915] font-semibold text-xs transition-colors"
        >
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          <span>{playing ? 'Pause Preview' : 'Play Storyboard'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setPlaying(false);
            onSceneChange(0);
          }}
          className="p-2 rounded-lg bg-white border border-[#C6A45B]/40 text-[#1C1915] hover:bg-[#EFE9DC]"
          aria-label="Restart storyboard"
        >
          <RotateCcw className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onSceneChange(Math.min(scenes.length - 1, safeIdx + 1))}
          disabled={safeIdx === scenes.length - 1}
          className="p-2 rounded-lg bg-white border border-[#C6A45B]/40 text-[#1C1915] hover:bg-[#EFE9DC] disabled:opacity-40"
          aria-label="Next scene"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-[#6E6557]">
        <span>
          Scene {safeIdx + 1} of {scenes.length} · {scene.label} · {cropSpec.label}
        </span>
        {secondaryAsset && (
          <span className="inline-flex items-center rounded border border-[#E2E6EC] bg-[#F8FAFC] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowSecondShot(false)}
              className={`px-2 py-0.5 text-[10px] font-semibold ${
                !showSecondShot ? 'bg-[#0F172A] text-white' : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Shot A
            </button>
            <button
              type="button"
              onClick={() => setShowSecondShot(true)}
              className={`px-2 py-0.5 text-[10px] font-semibold ${
                showSecondShot ? 'bg-[#0F172A] text-white' : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Shot B
            </button>
          </span>
        )}
      </div>
    </div>
  );
};
