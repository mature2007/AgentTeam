import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckIcon, ChevronDownIcon, Search, Settings2, Plus, KeyRound, RefreshCw, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  ctxLabel, effectiveModelId, fetchLiveModels, findModel, logoFor, modelDisplayName, shortProviderName, vendorOf,
  type AiState, type LiveModel, type ModelRow, type ProviderRow,
} from '@/lib/models';

interface ModelPickerProps {
  ai: AiState | null;
  providers: ProviderRow[];
  onSwitch: (providerId: string, modelId: string) => Promise<boolean>;
  onManage: (providerId?: string) => void;
  onNotice: (text: string) => void;
}

type Tab = 'default' | 'live' | 'custom';

const PAGE = 60;

export function ModelPicker({ ai, providers, onSwitch, onManage, onNotice }: ModelPickerProps) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('default');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  // 线上清单：每家供应商各拉一次，切页签不重复请求。
  const keyed = useMemo(() => providers.filter((p) => p.has_key), [providers]);
  const [liveProvider, setLiveProvider] = useState('');
  const [live, setLive] = useState<Record<string, LiveModel[]>>({});
  const [liveError, setLiveError] = useState<Record<string, string>>({});
  const [liveLoading, setLiveLoading] = useState('');
  const [vendor, setVendor] = useState('');
  const [shown, setShown] = useState(PAGE);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setVendor('');
    setShown(PAGE);
    const t = window.setTimeout(() => searchRef.current?.focus(), 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open || tab !== 'live') return;
    const target = liveProvider || keyed[0]?.id || '';
    if (!target) return;
    if (live[target] || liveLoading === target) return;
    setLiveProvider(target);
    setLiveLoading(target);
    void fetchLiveModels(target).then((res) => {
      setLiveLoading('');
      if (res.ok) {
        setLive((prev) => ({ ...prev, [target]: res.models }));
        setLiveError((prev) => ({ ...prev, [target]: '' }));
      } else {
        setLiveError((prev) => ({ ...prev, [target]: res.error || '拉取失败' }));
      }
    });
  }, [open, tab, liveProvider, keyed, live, liveLoading]);

  const refreshLive = async () => {
    const target = liveProvider || keyed[0]?.id || '';
    if (!target) return;
    setLiveLoading(target);
    const res = await fetchLiveModels(target, true);
    setLiveLoading('');
    if (res.ok) {
      setLive((prev) => ({ ...prev, [target]: res.models }));
      setLiveError((prev) => ({ ...prev, [target]: '' }));
      onNotice(`已刷新：${res.models.length} 个线上模型。`);
    } else {
      setLiveError((prev) => ({ ...prev, [target]: res.error || '拉取失败' }));
    }
  };

  const currentProvider = providers.find((p) => p.id === ai?.provider) || null;
  const activeModelId = effectiveModelId(currentProvider, ai?.model || '');
  const currentModel = currentProvider ? findModel(providers, currentProvider.id, activeModelId) : null;
  const triggerText = currentModel ? modelDisplayName(currentModel) : activeModelId || '选择模型';

  const presetGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list =
      tab === 'custom'
        ? providers.filter((p) => p.requires_manual_base_url || p.models.some((m) => m.custom))
        : providers.filter((p) => !p.requires_manual_base_url);
    return list
      .map((p) => ({
        provider: p,
        models: p.models.filter(
          (m) =>
            !q ||
            m.id.toLowerCase().includes(q) ||
            (m.label || '').toLowerCase().includes(q) ||
            p.label.toLowerCase().includes(q),
        ),
      }))
      .filter((g) => g.models.length > 0);
  }, [providers, tab, query]);

  // 线上清单：先按厂商过滤，再分组；几百条只渲染前 shown 条，滚到底自动加。
  const liveRows = live[liveProvider] || [];
  const liveVendors = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of liveRows) counts.set(vendorOf(m), (counts.get(vendorOf(m)) || 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [liveRows]);

  const liveFiltered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return liveRows.filter(
      (m) => (!vendor || vendorOf(m) === vendor) && (!q || m.id.toLowerCase().includes(q) || m.owned_by.toLowerCase().includes(q)),
    );
  }, [liveRows, vendor, query]);

  const liveGroups = useMemo(() => {
    const groups: { vendor: string; models: LiveModel[] }[] = [];
    for (const m of liveFiltered.slice(0, shown)) {
      const v = vendorOf(m);
      const last = groups[groups.length - 1];
      if (last && last.vendor === v) last.models.push(m);
      else groups.push({ vendor: v, models: [m] });
    }
    return groups;
  }, [liveFiltered, shown]);

  const pick = async (p: ProviderRow, modelId: string, label: string, retired = false) => {
    if (retired) {
      onNotice(`「${label}」已经退役，选了会直接报错。`);
      return;
    }
    if (!p.has_key) {
      onNotice(`「${shortProviderName(p.label, p.id)}」还没填 API Key，先去配置。`);
      onManage(p.id);
      setOpen(false);
      return;
    }
    if (currentProvider && p.id === currentProvider.id && modelId === activeModelId) {
      setOpen(false);
      return;
    }
    setBusy(`${p.id}/${modelId}`);
    const ok = await onSwitch(p.id, modelId);
    setBusy('');
    if (ok) setOpen(false);
  };

  const presetRow = (p: ProviderRow, m: ModelRow) => {
    const selected = !!currentProvider && currentProvider.id === p.id && activeModelId === m.id;
    const retired = m.available === false;
    const pending = busy === `${p.id}/${m.id}`;
    return (
      <button
        key={`${p.id}/${m.id}`}
        type="button"
        onClick={() => void pick(p, m.id, modelDisplayName(m), retired)}
        className={cn(
          'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors',
          selected ? 'bg-active' : 'hover:bg-hover',
          retired && 'opacity-55',
        )}
      >
        <span className="flex w-4 shrink-0 justify-center">
          {selected ? <CheckIcon className="h-3.5 w-3.5 text-accent" /> : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className={cn('truncate text-[13px] text-ink', retired && 'line-through')}>
              {modelDisplayName(m)}
            </span>
            {m.recommended ? (
              <span className="shrink-0 rounded bg-ok-soft px-1 py-px text-[10px] text-ok">推荐</span>
            ) : null}
            {m.vision ? (
              <span className="shrink-0 rounded border border-line px-1 py-px text-[10px] text-ink-3">视觉</span>
            ) : null}
            {retired ? (
              <span className="shrink-0 rounded border border-danger-line bg-danger-soft px-1 py-px text-[10px] text-danger">
                已退役
              </span>
            ) : null}
            {m.custom ? (
              <span className="shrink-0 rounded border border-line px-1 py-px text-[10px] text-ink-3">手填</span>
            ) : null}
          </span>
          <span className="block truncate font-mono text-[10.5px] text-ink-3">
            {pending ? '切换中…' : m.id}
          </span>
        </span>
        <span className="shrink-0 text-[11px] tabular-nums text-ink-3">{ctxLabel(m.context_window)}</span>
      </button>
    );
  };

  const liveProviderRow = keyed.find((p) => p.id === liveProvider) || null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex h-7 items-center gap-1.5 rounded-md px-1.5 text-[12.5px] whitespace-nowrap text-ink transition hover:bg-hover active:scale-95"
      >
        {logoFor(ai?.provider || '') ? (
          <img src={logoFor(ai?.provider || '') as string} alt="" className="h-3.5 w-3.5 rounded-[3px] object-contain" />
        ) : null}
        <span className="max-w-[200px] truncate">{triggerText}</span>
        <ChevronDownIcon width={15} height={15} className="opacity-60" />
      </button>

      {open ? (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 bottom-full z-50 mb-1.5 flex w-[380px] max-w-[94vw] flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-xl">
            <div className="grid grid-cols-3 gap-1 p-1.5">
              {(
                [
                  ['default', '默认'],
                  ['live', '线上'],
                  ['custom', '自定义'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTab(id);
                    setShown(PAGE);
                  }}
                  className={cn(
                    'h-8 rounded-lg text-[13px] transition-colors',
                    tab === id ? 'bg-active font-medium text-ink' : 'text-ink-3 hover:bg-hover',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="px-2.5 pb-2">
              <div className="flex items-center gap-1.5 rounded-lg border border-line bg-paper px-2.5 py-1.5">
                <Search className="h-3.5 w-3.5 text-ink-3" />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setShown(PAGE);
                  }}
                  placeholder={tab === 'live' ? '搜索线上模型 ID' : '搜索模型或供应商'}
                  className="w-full min-w-0 bg-transparent text-[12.5px] focus:outline-none"
                />
              </div>
            </div>

            {tab === 'live' ? (
              keyed.length === 0 ? (
                <div className="px-4 py-8 text-center text-[12.5px] text-ink-3">
                  还没有哪一家填了 API Key。
                  <div className="mt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onManage();
                      }}
                      className="rounded-lg border border-line px-3 py-1.5 text-[12px] text-ink-2 hover:bg-hover"
                    >
                      去配置
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1 px-2.5 pb-2">
                    {keyed.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setLiveProvider(p.id);
                          setVendor('');
                          setShown(PAGE);
                        }}
                        className={cn(
                          'flex items-center gap-1 rounded-full border px-2 py-1 text-[11.5px] transition-colors',
                          liveProvider === p.id
                            ? 'border-accent bg-accent-soft text-ink'
                            : 'border-line text-ink-3 hover:bg-hover',
                        )}
                      >
                        {logoFor(p.id) ? (
                          <img src={logoFor(p.id) as string} alt="" className="h-3.5 w-3.5 rounded-[2px] object-contain" />
                        ) : null}
                        {shortProviderName(p.label, p.id)}
                      </button>
                    ))}
                  </div>

                  {liveVendors.length > 1 ? (
                    <div className="flex gap-1 overflow-x-auto px-2.5 pb-2">
                      <button
                        type="button"
                        onClick={() => {
                          setVendor('');
                          setShown(PAGE);
                        }}
                        className={cn(
                          'shrink-0 rounded-full px-2 py-0.5 text-[11px]',
                          !vendor ? 'bg-active text-ink' : 'text-ink-3 hover:bg-hover',
                        )}
                      >
                        全部 {liveRows.length}
                      </button>
                      {liveVendors.slice(0, 40).map(([v, n]) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => {
                            setVendor(v);
                            setShown(PAGE);
                          }}
                          className={cn(
                            'shrink-0 rounded-full px-2 py-0.5 text-[11px]',
                            vendor === v ? 'bg-active text-ink' : 'text-ink-3 hover:bg-hover',
                          )}
                        >
                          {v} {n}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  <div
                    ref={listRef}
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120) {
                        setShown((n) => (n < liveFiltered.length ? n + PAGE : n));
                      }
                    }}
                    className="max-h-[320px] flex-1 overflow-y-auto px-1.5 pb-1.5"
                  >
                    {liveLoading === liveProvider ? (
                      <div className="flex items-center justify-center gap-2 py-10 text-[12.5px] text-ink-3">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" /> 正在问供应商要模型清单…
                      </div>
                    ) : liveError[liveProvider] ? (
                      <div className="px-3 py-8 text-center text-[12.5px] text-danger">{liveError[liveProvider]}</div>
                    ) : liveFiltered.length === 0 ? (
                      <div className="px-3 py-8 text-center text-[12.5px] text-ink-3">没有匹配的模型。</div>
                    ) : (
                      liveGroups.map((g) => (
                        <div key={g.vendor} className="mb-1.5">
                          <div className="px-2 py-1 text-[11px] text-ink-3">{g.vendor}</div>
                          {g.models.map((m) => {
                            const selected =
                              !!currentProvider && currentProvider.id === liveProvider && activeModelId === m.id;
                            const pending = busy === `${liveProvider}/${m.id}`;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => liveProviderRow && void pick(liveProviderRow, m.id, m.id)}
                                className={cn(
                                  'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors',
                                  selected ? 'bg-active' : 'hover:bg-hover',
                                )}
                              >
                                <span className="flex w-4 shrink-0 justify-center">
                                  {selected ? <CheckIcon className="h-3.5 w-3.5 text-accent" /> : null}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-[12.5px] text-ink">{m.id}</span>
                                  {pending ? (
                                    <span className="block text-[10.5px] text-ink-3">切换中…</span>
                                  ) : m.owned_by ? (
                                    <span className="block truncate text-[10.5px] text-ink-3">{m.owned_by}</span>
                                  ) : null}
                                </span>
                                <span className="shrink-0 text-[11px] tabular-nums text-ink-3">
                                  {ctxLabel(m.context_window)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ))
                    )}
                    {liveFiltered.length > shown ? (
                      <button
                        type="button"
                        onClick={() => setShown((n) => n + PAGE)}
                        className="mt-1 w-full rounded-lg py-2 text-center text-[12px] text-ink-3 hover:bg-hover"
                      >
                        加载更多（还有 {liveFiltered.length - shown} 个）
                      </button>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2 border-t border-line px-3 py-2 text-[11.5px] text-ink-3">
                    <span>
                      共 {liveRows.length} 个线上模型
                      {liveFiltered.length !== liveRows.length ? ` · 筛出 ${liveFiltered.length}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => void refreshLive()}
                      className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-1 hover:bg-hover hover:text-ink-2"
                    >
                      <RefreshCw className={cn('h-3 w-3', liveLoading === liveProvider && 'animate-spin')} /> 刷新
                    </button>
                  </div>
                </>
              )
            ) : (
              <div className="max-h-[340px] flex-1 overflow-y-auto px-1.5 pb-1.5">
                {presetGroups.length === 0 ? (
                  <div className="px-3 py-8 text-center text-[12.5px] text-ink-3">没有匹配的模型。</div>
                ) : (
                  presetGroups.map(({ provider, models }) => (
                    <div key={provider.id} className="mb-1.5">
                      <div className="flex items-center gap-1.5 px-2 py-1">
                        {logoFor(provider.id) ? (
                          <img src={logoFor(provider.id) as string} alt="" className="h-3.5 w-3.5 rounded-[3px] object-contain" />
                        ) : (
                          <span className="flex h-3.5 w-3.5 items-center justify-center rounded-[3px] bg-ink-3 text-[9px] text-paper">
                            {shortProviderName(provider.label, provider.id).slice(0, 1)}
                          </span>
                        )}
                        <span className="truncate text-[11.5px] text-ink-3">
                          {shortProviderName(provider.label, provider.id)}
                        </span>
                        {provider.has_key ? null : (
                          <span className="ml-auto inline-flex items-center gap-0.5 text-[10.5px] text-warn">
                            <KeyRound className="h-2.5 w-2.5" /> 未配置 Key
                          </span>
                        )}
                      </div>
                      {models.map((m) => presetRow(provider, m))}
                    </div>
                  ))
                )}

                {tab === 'custom' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onManage('custom');
                    }}
                    className="mt-1 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[12.5px] text-ink-2 hover:bg-hover"
                  >
                    <Plus className="h-3.5 w-3.5 text-ink-3" /> 添加自定义模型（OpenAI 兼容端点）
                  </button>
                ) : null}
              </div>
            )}

            <div className="border-t border-line">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onManage(currentProvider?.id);
                }}
                className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-[13px] text-ink-2 transition-colors hover:bg-hover"
              >
                <Settings2 className="h-3.5 w-3.5 text-ink-3" /> 模型管理
              </button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
