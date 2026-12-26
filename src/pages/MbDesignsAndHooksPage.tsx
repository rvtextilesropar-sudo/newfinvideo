import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Layers,
  Loader2,
  Palette,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch, buildMediaUrl, downloadAuthenticatedFile } from '../services/api';
import { MbImportJsonCsvModal } from '../components/MbImportJsonCsvModal';
import {
  MB_EPIC_LABELS,
  MB_HOOK_MOOD_META,
  MB_MOOD_THEMES,
  MB_MOOD_THEME_LIST,
  type MBEpic,
  type MBHookMood,
  type MBMoodThemeId,
  type MBStoryRecord,
} from '../shared/mbRahasyaTypes';

interface DesignItem {
  designKey: string;
  templateId: string;
  displayName: string;
  epic: MBEpic;
  themeId: MBMoodThemeId;
  layoutStyle: string;
  preferredCharacters: string[];
  description: string;
  isLightTheme: boolean;
  isActive: boolean;
}

interface HookItem {
  id: number;
  phraseKey: string;
  mood: MBHookMood;
  epic: MBEpic;
  text: string;
  textHinglish?: string;
  isActive: boolean;
}

interface CarouselSummary {
  deckKey: string;
  mediaType: string;
  epic: string;
  format: string;
  themeId: string;
  title: string;
  caption: string;
  hashtags: string;
  slideCount: number;
  createdAt: string;
}

type HubTab = 'designs' | 'hooks' | 'carousels';

export const MbDesignsAndHooksPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<HubTab>('designs');
  const [epicFilter, setEpicFilter] = useState<'all' | MBEpic>('all');
  const [moodFilter, setMoodFilter] = useState<'all' | MBHookMood>('all');
  const [hookLang, setHookLang] = useState<'both' | 'hi' | 'hinglish'>('both');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Add Hook Form
  const [newHookText, setNewHookText] = useState('');
  const [newHookEpic, setNewHookEpic] = useState<MBEpic>('empires');
  const [newHookMood, setNewHookMood] = useState<MBHookMood>('question');
  const [showImportModal, setShowImportModal] = useState(false);

  // Carousel / Image Generator Form
  const [genStoryId, setGenStoryId] = useState<string>('auto');
  const [genEpic, setGenEpic] = useState<MBEpic>('empires');
  const [genMood, setGenMood] = useState<MBHookMood>('question');
  const [genTheme, setGenTheme] = useState<MBMoodThemeId>('wallstreet_obsidian');
  const [genFormat, setGenFormat] = useState<'4:5' | '1:1' | '16:9'>('4:5');
  const [genSingle, setGenSingle] = useState(false);
  const [previewDeck, setPreviewDeck] = useState<CarouselSummary | null>(null);

  const flash = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice((p) => (p?.text === text ? null : p)), 4500);
  };

  const { data: designsData, isLoading: designsLoading } = useQuery({
    queryKey: ['mb-designs', epicFilter],
    queryFn: () =>
      apiFetch<{ designs: DesignItem[] }>(
        `/mb/designs${epicFilter !== 'all' ? `?epic=${epicFilter}` : ''}`
      ),
  });

  const { data: hooksData, isLoading: hooksLoading } = useQuery({
    queryKey: ['mb-hooks', epicFilter, moodFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (epicFilter !== 'all') qs.set('epic', epicFilter);
      if (moodFilter !== 'all') qs.set('mood', moodFilter);
      return apiFetch<{ hooks: HookItem[] }>(`/mb/hooks?${qs.toString()}`);
    },
  });

  const { data: storiesData } = useQuery({
    queryKey: ['mb-stories-picker'],
    queryFn: () => apiFetch<{ stories: MBStoryRecord[] }>('/mb/stories'),
  });

  const { data: carouselsData } = useQuery({
    queryKey: ['mb-carousels'],
    queryFn: () => apiFetch<{ carousels: CarouselSummary[] }>('/mb/carousels'),
  });

  const toggleDesignMut = useMutation({
    mutationFn: (p: { templateId: string; isActive: boolean }) =>
      apiFetch(`/mb/designs/${encodeURIComponent(p.templateId)}/toggle`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: p.isActive }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['mb-designs'] }),
  });

  const addHookMut = useMutation({
    mutationFn: () =>
      apiFetch('/mb/hooks', {
        method: 'POST',
        body: JSON.stringify({ text: newHookText.trim(), epic: newHookEpic, mood: newHookMood }),
      }),
    onSuccess: () => {
      setNewHookText('');
      queryClient.invalidateQueries({ queryKey: ['mb-hooks'] });
      flash('ok', 'New hook added to the Financial Documentary Studio bank.');
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Could not add hook.'),
  });

  const deleteHookMut = useMutation({
    mutationFn: (id: number) => apiFetch(`/mb/hooks/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['mb-hooks'] });
      flash('ok', 'Hook removed.');
    },
  });

  const genCarouselMut = useMutation({
    mutationFn: () =>
      apiFetch<{ deck: CarouselSummary }>('/mb/carousels/generate', {
        method: 'POST',
        body: JSON.stringify({
          storyId: genStoryId !== 'auto' ? Number(genStoryId) : undefined,
          epic: genStoryId === 'auto' ? genEpic : undefined,
          hookMood: genMood,
          themeId: genTheme,
          format: genFormat,
          singleImage: genSingle,
        }),
      }),
    onSuccess: (res) => {
      setPreviewDeck(res.deck);
      queryClient.invalidateQueries({ queryKey: ['mb-carousels'] });
      flash(
        'ok',
        `Generated ${res.deck.slideCount} Financial Documentary Studio ${res.deck.slideCount === 1 ? 'poster' : 'carousel slides'} (${res.deck.format}).`
      );
    },
    onError: (err) => flash('err', err instanceof Error ? err.message : 'Generation failed.'),
  });

  const designs = designsData?.designs || [];
  const hooks = hooksData?.hooks || [];
  const carousels = carouselsData?.carousels || [];
  const stories = storiesData?.stories || [];

  const activeDeck = useMemo(
    () => previewDeck || carousels[0] || null,
    [previewDeck, carousels]
  );

  const copyText = (id: string, text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
    });
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#0F172A] text-white rounded-xl p-6 border border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold">
            Financial Documentary Studio — Designs, Hooks & Carousels
          </h1>
          <p className="text-xs text-slate-300">
            Editorial templates, Hindi/Hinglish documentary opening hooks, and social carousel generator.
          </p>
        </div>
        <div className="flex gap-2.5">
          <div className="rounded-lg bg-slate-800/80 border border-slate-700 px-3.5 py-2 text-center">
            <div className="text-lg font-bold text-[#D4A754] tabular-nums">{designs.length}</div>
            <div className="text-[10px] uppercase tracking-wider text-slate-300">Designs</div>
          </div>
          <div className="rounded-lg bg-slate-800/80 border border-slate-700 px-3.5 py-2 text-center">
            <div className="text-lg font-bold text-[#D4A754] tabular-nums">{hooks.length}</div>
            <div className="text-[10px] uppercase tracking-wider text-slate-300">Hooks</div>
          </div>
          <div className="rounded-lg bg-slate-800/80 border border-slate-700 px-3.5 py-2 text-center">
            <div className="text-lg font-bold text-[#D4A754] tabular-nums">{carousels.length}</div>
            <div className="text-[10px] uppercase tracking-wider text-slate-300">Decks</div>
          </div>
        </div>
      </div>

      {notice && (
        <div
          className={`px-4 py-3 rounded-lg text-xs font-medium border ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E2E6EC] pb-2">
        {[
          { id: 'designs' as HubTab, label: `Documentary Designs (${designs.length || 36})`, icon: Palette },
          { id: 'hooks' as HubTab, label: `Hindi & Hinglish Hooks (${hooks.length || 50})`, icon: Sparkles },
          { id: 'carousels' as HubTab, label: 'Carousels & Posters', icon: Layers },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#0F172A] text-white'
                  : 'bg-white border border-[#E2E6EC] text-[#475569] hover:bg-[#F6F7F9]'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#D4A754]' : ''}`} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Series Filter */}
      {(tab === 'designs' || tab === 'hooks') && (
        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'empires', 'crises', 'india'] as const).map((ep) => (
            <button
              key={ep}
              type="button"
              onClick={() => setEpicFilter(ep)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                epicFilter === ep
                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                  : 'bg-white border-[#E2E6EC] text-[#475569] hover:bg-[#F6F7F9]'
              }`}
            >
              {ep === 'all' ? 'All Series' : MB_EPIC_LABELS[ep]}
            </button>
          ))}
          {tab === 'hooks' && (
            <div className="ml-auto flex items-center gap-2">
              <div className="inline-flex rounded-lg border border-[#E2E6EC] bg-white p-0.5 text-[11px]">
                {(['both', 'hi', 'hinglish'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setHookLang(lang)}
                    className={`px-2.5 py-1 rounded-md font-medium ${
                      hookLang === lang ? 'bg-[#0F172A] text-white' : 'text-[#475569]'
                    }`}
                  >
                    {lang === 'both' ? 'Both' : lang === 'hi' ? 'Hindi' : 'Hinglish'}
                  </button>
                ))}
              </div>
              <select
                value={moodFilter}
                onChange={(e) => setMoodFilter(e.target.value as 'all' | MBHookMood)}
                className="px-3 py-1.5 rounded-lg bg-white border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                <option value="all">All Hook Angles</option>
                {(Object.keys(MB_HOOK_MOOD_META) as MBHookMood[]).map((m) => (
                  <option key={m} value={m}>
                    {MB_HOOK_MOOD_META[m].label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* TAB 1: DESIGNS */}
      {tab === 'designs' && (
        designsLoading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#B8862D]" />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {designs.map((d) => {
              const theme = MB_MOOD_THEMES[d.themeId] || MB_MOOD_THEMES.wallstreet_obsidian;
              return (
                <div
                  key={d.designKey}
                  className="bg-white rounded-xl border border-[#E2E6EC] overflow-hidden flex flex-col justify-between"
                >
                  <div
                    className="h-28 p-3.5 flex flex-col justify-between"
                    style={{
                      background: `linear-gradient(135deg, ${theme.primaryColor} 0%, ${theme.badgeBg} 100%)`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#FCD34D]">
                        {MB_EPIC_LABELS[d.epic] || d.epic}
                      </span>
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: theme.highlightColor }}
                      />
                    </div>
                    <div className="text-xs font-bold text-white leading-snug">{d.displayName}</div>
                  </div>
                  <div className="p-3.5 space-y-2.5">
                    <p className="text-[11px] text-[#475569]">{d.description}</p>
                    <div className="text-[10px] text-[#64748B] capitalize">
                      Domains: {(d.preferredCharacters || []).map((c) => c.replace(/_/g, ' ')).join(', ')}
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-[#E2E6EC]">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-[#B8862D]">
                        {d.isActive ? 'Active' : 'Paused'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          toggleDesignMut.mutate({ templateId: d.templateId, isActive: !d.isActive })
                        }
                        className={`px-2.5 py-1 rounded text-[10px] font-semibold border ${
                          d.isActive
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-[#F6F7F9] border-[#E2E6EC] text-[#475569]'
                        }`}
                      >
                        {d.isActive ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {/* TAB 2: HINDI & HINGLISH HOOKS BANK */}
      {tab === 'hooks' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-[#E2E6EC] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[#0F172A]">Add Custom Opening Hook</div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadAuthenticatedFile('/mb/import/demo/hooks-csv', 'financial_hooks_demo.csv')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F6F7F9] hover:bg-[#E2E6EC] border border-[#E2E6EC] text-[11px] font-semibold text-[#0F172A]"
                >
                  <Download className="h-3.5 w-3.5 text-[#B8862D]" />
                  <span>Demo Hooks CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowImportModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white text-[11px] font-semibold"
                >
                  <Upload className="h-3.5 w-3.5 text-[#D4A754]" />
                  <span>Import Hooks / Scripts (JSON & CSV)</span>
                </button>
              </div>
            </div>
            <div className="flex flex-col md:flex-row gap-2.5">
              <input
                value={newHookText}
                onChange={(e) => setNewHookText(e.target.value)}
                placeholder="Write a curiosity-building Hindi or Hinglish opening hook..."
                className="flex-1 px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              />
              <select
                value={newHookEpic}
                onChange={(e) => setNewHookEpic(e.target.value as MBEpic)}
                className="px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                <option value="empires">Empires & Billionaires</option>
                <option value="crises">Scams, Crashes & Systems</option>
                <option value="india">India & Middle Class</option>
              </select>
              <select
                value={newHookMood}
                onChange={(e) => setNewHookMood(e.target.value as MBHookMood)}
                className="px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                {(Object.keys(MB_HOOK_MOOD_META) as MBHookMood[]).map((m) => (
                  <option key={m} value={m}>
                    {MB_HOOK_MOOD_META[m].label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={newHookText.trim().length < 8 || addHookMut.isPending}
                onClick={() => addHookMut.mutate()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] text-white font-semibold text-xs disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5 text-[#D4A754]" />
                <span>Add Hook</span>
              </button>
            </div>
          </div>

          {hooksLoading ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-[#B8862D]" />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {hooks.map((h) => (
                <div
                  key={h.id}
                  className="bg-white rounded-xl border border-[#E2E6EC] p-4 flex flex-col justify-between gap-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
                      <span className="text-[#B8862D]">
                        {MB_HOOK_MOOD_META[h.mood]?.label || h.mood}
                      </span>
                      <span className="text-[#CBD5E1]">·</span>
                      <span className="text-[#475569]">
                        {MB_EPIC_LABELS[h.epic] || h.epic}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            String(h.id),
                            hookLang === 'hinglish' && h.textHinglish ? h.textHinglish : h.text
                          )
                        }
                        className="p-1.5 rounded hover:bg-[#F6F7F9] text-[#475569]"
                        aria-label="Copy hook"
                      >
                        {copiedId === String(h.id) ? (
                          <Check className="h-3.5 w-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteHookMut.mutate(h.id)}
                        className="p-1.5 rounded hover:bg-red-50 text-red-600"
                        aria-label="Delete hook"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {(hookLang === 'both' || hookLang === 'hi') && (
                    <p className="text-xs font-medium text-[#0F172A] leading-relaxed">{h.text}</p>
                  )}
                  {(hookLang === 'both' || hookLang === 'hinglish') && h.textHinglish && (
                    <p className="text-xs text-[#475569] leading-relaxed border-t border-[#F1F5F9] pt-2">
                      {h.textHinglish}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CAROUSEL & IMAGE GENERATOR */}
      {tab === 'carousels' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-5 bg-white rounded-xl border border-[#E2E6EC] p-5 space-y-4">
            <h2 className="font-display text-lg font-semibold text-[#0F172A]">
              Generate Documentary Carousel or Poster
            </h2>
            <p className="text-xs text-[#64748B]">
              Renders financial documentary slides with editorial typography, Hindi/Hinglish hooks, and source attribution.
            </p>

            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-[#475569]">Story</span>
              <select
                value={genStoryId}
                onChange={(e) => setGenStoryId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
              >
                <option value="auto">Auto-pick by Series</option>
                {stories.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    [{MB_EPIC_LABELS[s.epic] || s.epic}] {s.title}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[#475569]">Series</span>
                <select
                  value={genEpic}
                  onChange={(e) => setGenEpic(e.target.value as MBEpic)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
                >
                  <option value="empires">Empires & Billionaires</option>
                  <option value="crises">Scams, Crashes & Systems</option>
                  <option value="india">India & Middle Class</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[#475569]">Hook Angle</span>
                <select
                  value={genMood}
                  onChange={(e) => setGenMood(e.target.value as MBHookMood)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
                >
                  {(Object.keys(MB_HOOK_MOOD_META) as MBHookMood[]).map((m) => (
                    <option key={m} value={m}>
                      {MB_HOOK_MOOD_META[m].label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[#475569]">Theme</span>
                <select
                  value={genTheme}
                  onChange={(e) => setGenTheme(e.target.value as MBMoodThemeId)}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
                >
                  {MB_MOOD_THEME_LIST.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-[#475569]">Format</span>
                <select
                  value={genFormat}
                  onChange={(e) => setGenFormat(e.target.value as '4:5' | '1:1' | '16:9')}
                  className="w-full px-2.5 py-2 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#0F172A]"
                >
                  <option value="4:5">4:5 Instagram Portrait</option>
                  <option value="1:1">1:1 Square Post</option>
                  <option value="16:9">16:9 YouTube Thumbnail</option>
                </select>
              </label>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setGenSingle(false)}
                className={`flex-1 py-2 rounded-lg text-xs font-semibold border ${
                  !genSingle ? 'bg-[#0F172A] text-white border-[#0F172A]' : 'bg-[#F6F7F9] border-[#E2E6EC] text-[#475569]'
                }`}
              >
                Multi-Slide Carousel
              </button>
              <button
                type="button"
                onClick={() => setGenSingle(true)}
                className={`flex-1 py-2 rounded-lg text-xs font-semibold border ${
                  genSingle ? 'bg-[#0F172A] text-white border-[#0F172A]' : 'bg-[#F6F7F9] border-[#E2E6EC] text-[#475569]'
                }`}
              >
                Single Poster Image
              </button>
            </div>

            <button
              type="button"
              disabled={genCarouselMut.isPending}
              onClick={() => genCarouselMut.mutate()}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white font-semibold text-xs disabled:opacity-60"
            >
              {genCarouselMut.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#D4A754]" />
              ) : (
                <ImageIcon className="h-4 w-4 text-[#D4A754]" />
              )}
              <span>
                {genCarouselMut.isPending
                  ? 'Rendering Slides...'
                  : genSingle
                    ? 'Generate Documentary Poster'
                    : 'Generate Documentary Carousel'}
              </span>
            </button>
          </div>

          <div className="xl:col-span-7 space-y-4">
            {activeDeck ? (
              <div className="bg-white rounded-xl border border-[#E2E6EC] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#B8862D]">
                      {activeDeck.epic} · {activeDeck.format} · {activeDeck.slideCount} Slide(s)
                    </div>
                    <h3 className="font-display text-lg font-semibold text-[#0F172A]">
                      {activeDeck.title}
                    </h3>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {Array.from({ length: activeDeck.slideCount }).map((_, idx) => (
                    <div
                      key={`${activeDeck.deckKey}-${idx}`}
                      className="rounded-xl overflow-hidden border border-[#E2E6EC] bg-[#0F172A]"
                    >
                      <img
                        src={buildMediaUrl(
                          `/carousels/${encodeURIComponent(activeDeck.deckKey)}/slide/${idx + 1}.png`
                        )}
                        alt={`Slide ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-auto object-cover"
                      />
                    </div>
                  ))}
                </div>

                <div className="p-3 rounded-lg bg-[#F6F7F9] border border-[#E2E6EC] text-xs text-[#475569] whitespace-pre-line">
                  {activeDeck.caption}
                  {'\n\n'}
                  <span className="font-semibold text-[#B8862D]">{activeDeck.hashtags}</span>
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-dashed border-[#CBD5E1] p-10 text-center text-xs text-[#64748B]">
                Click &ldquo;Generate Documentary Carousel&rdquo; to render your first Financial Documentary Studio deck.
              </div>
            )}

            {carousels.length > 1 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {carousels.map((c) => (
                  <button
                    key={c.deckKey}
                    type="button"
                    onClick={() => setPreviewDeck(c)}
                    className={`text-left p-3 rounded-xl border transition-colors ${
                      activeDeck?.deckKey === c.deckKey
                        ? 'bg-[#F8FAFC] border-[#B8862D]'
                        : 'bg-white border-[#E2E6EC] hover:bg-[#F6F7F9]'
                    }`}
                  >
                    <div className="text-[10px] font-bold uppercase text-[#B8862D]">
                      {c.epic} · {c.slideCount} slides · {c.format}
                    </div>
                    <div className="text-xs font-semibold text-[#0F172A] truncate">{c.title}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <MbImportJsonCsvModal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        defaultScope="hooks"
        onImported={(res) => {
          queryClient.invalidateQueries({ queryKey: ['mb-hooks'] });
          if (res.importedScripts.length > 0) {
            queryClient.invalidateQueries({ queryKey: ['mb-scripts'] });
          }
          if (res.importedStories.length > 0) {
            queryClient.invalidateQueries({ queryKey: ['mb-stories-picker'] });
            queryClient.invalidateQueries({ queryKey: ['mb-stories'] });
          }
          flash(
            'ok',
            `Imported ${res.importedHooksCount} hook(s)${res.importedScripts.length ? ` and ${res.importedScripts.length} documentary script(s)` : ''}.`
          );
        }}
      />
    </div>
  );
};
