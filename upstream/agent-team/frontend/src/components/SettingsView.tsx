import { useEffect, useMemo, useState } from 'react';
import {
  User, SlidersHorizontal, Sparkles, FileText, ShieldCheck, MessageSquareText,
  Palette, Info, Search, Check, ExternalLink, KeyRound, Loader2, Save, RefreshCw, Download, Zap,
  ChevronRight, CircleCheck,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  ACCENT_META, applyTheme, readAccent, readTheme,
  type AccentId, type ThemeMode,
} from '@/lib/theme';
import { ctxLabel, effectiveModelId, logoFor, modelDisplayName, shortProviderName, type ModelRow, type ProviderRow } from '@/lib/models';

interface ProviderModel extends ModelRow {}

interface Provider extends ProviderRow {}

interface SettingsPayload {
  ok: boolean;
  config_path?: string;
  ai: {
    provider: string;
    model: string;
    base_url: string;
    has_key: boolean;
    key_masked: string;
    env_override: string;
  };
  security: { mode?: string; confirm_actions: string[]; confirm_closable: string[] };
  context: { compact_at: number; warn_at: number; keep_recent: number };
  behavior: { queue_mode: string };
  providers: Provider[];
}

interface StateStats {
  version?: string;
  provider?: string;
  model?: string;
  offline?: boolean;
  sessions?: number;
  stats?: { inbound?: number; outbound?: number; errors?: number };
  usage?: { total?: number };
  wechatConnected?: boolean;
}

type SectionId =
  | 'profile' | 'general' | 'model' | 'context' | 'security' | 'wechat' | 'import' | 'appearance' | 'about';

export type SettingsSectionId = SectionId;

const NAV: { group: string; items: { id: SectionId; label: string; icon: typeof User; kw: string }[] }[] = [
  {
    group: '个人',
    items: [
      { id: 'profile', label: '个人资料', icon: User, kw: 'profile 用户 昵称 头像 统计' },
      { id: 'general', label: '常规', icon: SlidersHorizontal, kw: '常规 队列 排队 打断' },
    ],
  },
  {
    group: 'AI',
    items: [
      { id: 'model', label: '模型与 API Key', icon: Sparkles, kw: '模型 provider api key deepseek 商汤 kimi 智谱' },
      { id: 'context', label: '上下文与压缩', icon: FileText, kw: '上下文 压缩 token 阈值' },
    ],
  },
  {
    group: '能力',
    items: [
      { id: 'security', label: '权限与安全', icon: ShieldCheck, kw: '权限 安全 确认 受控 完全访问' },
      { id: 'wechat', label: '微信接入', icon: MessageSquareText, kw: '微信 通道 接入' },
    ],
  },
  {
    group: '迁移',
    items: [
      { id: 'import', label: '导入本机 Agent', icon: Download, kw: '导入 迁移 claude codex cline cursor 会话 记忆 技能 插件' },
    ],
  },
  {
    group: '系统',
    items: [
      { id: 'appearance', label: '外观', icon: Palette, kw: '外观 主题 深浅色' },
      { id: 'about', label: '关于', icon: Info, kw: '关于 版本 许可 更新' },
    ],
  },
];

function SectionShell({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[680px] px-8 py-7">
      <h1 className="text-[18px] font-semibold leading-7 tracking-tight">{title}</h1>
      <p className="mt-1 text-[12px] text-ink-2">{desc}</p>
      <div className="mt-4">{children}</div>
    </div>
  );
}

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('rounded-card border border-line bg-panel p-3.5', className)}>{children}</div>;
}

export function SettingsView({
  onImported,
  section,
  onSectionChange,
  focusProvider,
  onSaved,
}: {
  onImported?: () => void;
  section?: SettingsSectionId;
  onSectionChange?: (s: SettingsSectionId) => void;
  focusProvider?: string;
  onSaved?: () => void;
} = {}) {
  const [innerSection, setInnerSection] = useState<SectionId>('profile');
  const active = section ?? innerSection;
  const setSection = (s: SectionId) => {
    setInnerSection(s);
    onSectionChange?.(s);
  };
  const [query, setQuery] = useState('');
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [stats, setStats] = useState<StateStats>({});
  const [loadError, setLoadError] = useState('');
  const [savingKind, setSavingKind] = useState('');
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = async () => {
    try {
      const [sr, str] = await Promise.all([fetch('/api/settings'), fetch('/api/state')]);
      const sd = (await sr.json()) as SettingsPayload;
      if (!sd.ok) throw new Error('设置接口失败');
      setData(sd);
      try {
        const st = await str.json();
        setStats({
          version: st?.stats?.version,
          provider: st?.stats?.provider,
          model: st?.stats?.model,
          offline: st?.stats?.offline,
          sessions: st?.stats?.sessions,
          stats: st?.stats?.stats,
          usage: st?.usage,
          wechatConnected: !!st?.wechat?.connected,
        });
      } catch {
        setStats({});
      }
      setLoadError('');
    } catch {
      setLoadError('读不到设置，检查本机服务（127.0.0.1:8848）是否在运行。');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const post = async (kind: string, body: Record<string, unknown>, okText: string) => {
    setSavingKind(kind);
    setSaveMsg(null);
    try {
      const r = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.ok === false) {
        setSaveMsg({ ok: false, text: String(d.detail || d.error || '保存失败') });
        return false;
      }
      setSaveMsg({ ok: true, text: okText });
      await load();
      onSaved?.();
      return true;
    } catch {
      setSaveMsg({ ok: false, text: '保存请求没发出去，检查本机服务。' });
      return false;
    } finally {
      setSavingKind('');
    }
  };

  const filtered = useMemo(
    () =>
      NAV.map((g) => ({
        ...g,
        items: g.items.filter(
          (it) => !query.trim() || (it.label + ' ' + it.kw).toLowerCase().includes(query.trim().toLowerCase()),
        ),
      })).filter((g) => g.items.length),
    [query],
  );

  if (loadError) {
    return (
      <div className="mx-auto max-w-[560px] px-6 py-16 text-center">
        <div className="rounded-card border border-danger-line bg-danger-soft px-4 py-3 text-[13px] text-danger">
          {loadError}
        </div>
        <button onClick={() => void load()} className="mt-3 inline-flex items-center gap-1 text-[13px] text-ink-2 underline">
          <RefreshCw className="h-3.5 w-3.5" /> 重试
        </button>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="flex h-full items-center justify-center text-[13px] text-ink-3">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> 正在读设置…
      </div>
    );
  }

  return (
    <div className="flex h-full">
      <aside className="flex w-[200px] shrink-0 flex-col border-r border-line bg-panel">
        <div className="px-3 pt-4">
          <div className="flex items-center gap-2 rounded-md border border-line bg-panel px-2 py-1">
            <Search className="h-3.5 w-3.5 text-ink-3" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索设置…"
              className="w-full bg-transparent text-[12px] focus:outline-none"
            />
          </div>
        </div>
        <div className="mt-3 flex-1 overflow-y-auto px-2 pb-4">
          {filtered.map((g) => (
            <div key={g.group} className="mt-3">
              <div className="px-2 pb-1 pt-3 text-[10.5px] font-medium tracking-wide text-ink-3">{g.group}</div>
              {g.items.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => {
                    setSection(it.id);
                    setSaveMsg(null);
                  }}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[12.5px] transition-colors active:scale-[0.99]',
                    active === it.id ? 'bg-active font-medium text-ink' : 'text-ink-2 hover:bg-hover',
                  )}
                >
                  <it.icon className="h-3.5 w-3.5" />
                  {it.label}
                </button>
              ))}
            </div>
          ))}
          {!filtered.length ? <div className="px-2.5 py-4 text-[12px] text-ink-3">没有匹配的设置项。</div> : null}
        </div>
      </aside>

      <div className="flex-1 overflow-y-auto">
        {active === 'profile' ? (
          <SectionShell title="个人资料" desc="本机账号与使用概览。所有数据只存在这台电脑上。">
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-accent text-[26px] font-semibold text-paper">
                A
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[17px] font-semibold">本机用户</span>
                  <span className="rounded-full border border-line bg-paper px-2 py-0.5 text-[11px] text-ink-2">
                    {stats.offline ? '离线模式' : '在线'}
                  </span>
                </div>
                <div className="mt-0.5 font-mono text-[11.5px] text-ink-3">local · 数据目录在本机</div>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-4 divide-x divide-line rounded-card border border-line bg-panel">
              {[
                { n: String(stats.sessions ?? '-'), t: '会话' },
                { n: String((stats.stats?.inbound ?? 0) + (stats.stats?.outbound ?? 0)), t: '消息收发' },
                { n: String(stats.usage?.total ?? 0), t: '累计 tokens' },
                { n: `v${stats.version ?? '-'}`, t: '版本' },
              ].map((x) => (
                <div key={x.t} className="px-4 py-4 text-center">
                  <div className="text-[16px] font-semibold tabular-nums">{x.n}</div>
                  <div className="mt-0.5 text-[11.5px] text-ink-3">{x.t}</div>
                </div>
              ))}
            </div>

            <div className="mt-5 text-[12px] font-medium text-ink-2">当前模型</div>
            <CurrentModelCard data={data} onConfigure={() => setSection('model')} />
          </SectionShell>
        ) : null}

        {active === 'general' ? <GeneralSection data={data} post={post} savingKind={savingKind} saveMsg={saveMsg} /> : null}
        {active === 'model' ? (
          <ModelSection
            data={data}
            post={post}
            savingKind={savingKind}
            saveMsg={saveMsg}
            focusProvider={focusProvider}
          />
        ) : null}
        {active === 'context' ? <ContextSection data={data} post={post} savingKind={savingKind} saveMsg={saveMsg} /> : null}
        {active === 'security' ? <SecuritySection data={data} post={post} savingKind={savingKind} saveMsg={saveMsg} /> : null}

        {active === 'wechat' ? (
          <SectionShell title="微信接入" desc="微信通道运行在旧版控制台中，新界面暂未接管。">
            <Card>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[13.5px]">{stats.wechatConnected ? '微信已连接' : '微信未连接'}</div>
                  <div className="mt-0.5 text-[11.5px] text-ink-3">
                    扫码绑定、掉线重连等操作请打开旧版控制台 http://127.0.0.1:8848
                  </div>
                </div>
                <span
                  className={cn(
                    'h-2.5 w-2.5 rounded-full',
                    stats.wechatConnected ? 'bg-ok' : 'bg-ink-3',
                  )}
                />
              </div>
            </Card>
          </SectionShell>
        ) : null}

        {active === 'appearance' ? <AppearanceSection /> : null}

        {active === 'import' ? <ImportSection onImported={onImported} /> : null}

        {active === 'about' ? (
          <SectionShell title="关于" desc="版本信息与配置位置。">
            <Card>
              <div className="text-[13.5px] font-medium">Agent Team v{stats.version || '0.7.x'}</div>
              <div className="mt-1 text-[12px] leading-5 text-ink-2">
                多智能体协作的数字员工工作台。源码公开，禁止商用与参赛（见仓库 LICENSE）。
              </div>
              <div className="mt-3 space-y-1 text-[11.5px] text-ink-3">
                {data.config_path ? <div className="font-mono">配置文件：{data.config_path}</div> : null}
                <div>前端：React 新界面（基于 assistant-ui，MIT 许可）。浏览器标题带「旧版控制台」字样的是旧界面。</div>
              </div>
              <a
                href="https://github.com/bo117/AgentTeam"
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex items-center gap-1 text-[12.5px] text-accent hover:underline"
              >
                github.com/bo117/AgentTeam <ExternalLink className="h-3 w-3" />
              </a>
            </Card>
          </SectionShell>
        ) : null}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- 常规 */

function GeneralSection({
  data, post, savingKind, saveMsg,
}: {
  data: SettingsPayload;
  post: (kind: string, body: Record<string, unknown>, okText: string) => Promise<boolean>;
  savingKind: string;
  saveMsg: { ok: boolean; text: string } | null;
}) {
  const [mode, setMode] = useState(data.behavior?.queue_mode || 'queue');
  return (
    <SectionShell title="常规" desc="消息排队与发送行为。">
      <div className="text-[12px] font-medium text-ink-2">任务进行中又发了一条消息</div>
      <div className="mt-1.5 grid grid-cols-2 gap-2.5">
        {[
          { id: 'queue', t: '排队', d: '等当前任务结束后再执行。稳妥，不打断。' },
          { id: 'interrupt', t: '打断', d: '立即停止当前任务，执行新消息。' },
        ].map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={() => setMode(o.id)}
            className={cn(
              'rounded-card border bg-panel p-3.5 text-left transition-colors active:scale-[0.99]',
              mode === o.id ? 'border-accent shadow-card' : 'border-line hover:border-ink-3',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-[13.5px] font-medium">{o.t}</span>
              {mode === o.id ? <Check className="h-4 w-4 text-accent" /> : null}
            </div>
            <div className="mt-1 text-[11.5px] leading-5 text-ink-3">{o.d}</div>
          </button>
        ))}
      </div>
      <SaveRow
        disabled={savingKind === 'general'}
        onClick={() => void post('general', { behavior: { queue_mode: mode } }, '已保存排队方式。')}
        saving={savingKind === 'general'}
        msg={saveMsg}
      />
    </SectionShell>
  );
}

/* ---------------------------------------------------------------- 模型 */

function currentProviderLabel(data: SettingsPayload): string {
  const p = data.providers.find((x) => x.id === data.ai.provider);
  return p ? shortProviderName(p.label, p.id) : '';
}

function CurrentModelCard({ data, onConfigure }: { data: SettingsPayload; onConfigure: () => void }) {
  const provider = data.providers.find((p) => p.id === data.ai.provider) || null;
  const modelId = effectiveModelId(provider, data.ai.model);
  const model = provider?.models.find((m) => m.id === modelId) || null;
  return (
    <Card className="mt-1.5 flex items-center gap-3">
      {logoFor(data.ai.provider) ? (
        <img src={logoFor(data.ai.provider) as string} alt="" className="h-7 w-7 rounded-md object-contain" />
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13.5px]">
          {currentProviderLabel(data) || '未配置'} ·{' '}
          <span className="font-mono text-[12.5px]">{model ? modelDisplayName(model) : modelId || '默认'}</span>
        </div>
        <div className="mt-0.5 text-[11.5px] text-ink-3">
          {data.ai.has_key ? '模型已就绪。' : '还没有可用的 API Key，当前只能规则应答。'}
        </div>
      </div>
      <button
        type="button"
        onClick={onConfigure}
        className="shrink-0 rounded-lg border border-line bg-panel px-3 py-1.5 text-[12.5px] text-ink-2 hover:bg-hover active:scale-95"
      >
        去配置
      </button>
    </Card>
  );
}

function ModelSection({
  data, post, savingKind, saveMsg, focusProvider,
}: {
  data: SettingsPayload;
  post: (kind: string, body: Record<string, unknown>, okText: string) => Promise<boolean>;
  savingKind: string;
  saveMsg: { ok: boolean; text: string } | null;
  focusProvider?: string;
}) {
  const [openId, setOpenId] = useState<string>(focusProvider || data.ai.provider || '');
  const [query, setQuery] = useState('');
  const [provider, setProvider] = useState(data.ai.provider || '');
  const [model, setModel] = useState(data.ai.model || '');
  const [baseUrl, setBaseUrl] = useState(data.ai.base_url || '');
  const [apiKey, setApiKey] = useState('');
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (focusProvider) setOpenId(focusProvider);
  }, [focusProvider]);

  // 保存后 data 会刷新：把表单回填成磁盘上的真实值，不然界面显示的和实际用的不是一份。
  useEffect(() => {
    const p = data.providers.find((x) => x.id === openId);
    if (!p) return;
    const isActive = p.id === data.ai.provider;
    setProvider(p.id);
    setModel(isActive ? data.ai.model : '');
    setBaseUrl(isActive ? data.ai.base_url : '');
  }, [data, openId]);

  const selected = data.providers.find((p) => p.id === openId) || null;
  const current = data.providers.find((p) => p.id === data.ai.provider) || null;
  const currentModel = current?.models.find((m) => m.id === effectiveModelId(current, data.ai.model)) || null;

  const open = (p: Provider) => {
    setOpenId(p.id);
    const isActive = p.id === data.ai.provider;
    setProvider(p.id);
    setModel(isActive ? data.ai.model : '');
    setBaseUrl(isActive ? data.ai.base_url : '');
    setApiKey('');
    setTestMsg(null);
  };

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.providers.filter(
      (p) =>
        !q ||
        p.label.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.models.some((m) => m.id.toLowerCase().includes(q) || (m.label || '').toLowerCase().includes(q)),
    );
  }, [data.providers, query]);

  const testConn = async () => {
    setTesting(true);
    setTestMsg(null);
    try {
      const body: Record<string, unknown> = { provider, model, base_url: baseUrl, use_saved_key: true };
      if (apiKey.trim()) body.api_key = apiKey.trim();
      const r = await fetch('/api/ai/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setTestMsg({ ok: false, text: String(d.detail || '测试请求被拒绝') });
        return;
      }
      const checks = d.checks || {};
      const pass = !!checks.chat;
      const detail = d.details?.test || d.error || '';
      const bits = [
        checks.chat ? '对话 ✓' : '对话 ✗',
        checks.json ? 'JSON ✓' : 'JSON ✗',
        checks.tools ? '工具调用 ✓' : '工具调用 ✗',
      ].join(' · ');
      setTestMsg({ ok: pass, text: pass ? bits : `${bits}${detail ? ` · ${detail}` : ''}` });
    } catch {
      setTestMsg({ ok: false, text: '测试请求没发出去。' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <SectionShell title="模型与 API Key" desc="每家供应商填一次 Key，之后在对话里直接切模型。Key 只存在本机配置文件里。">
      <div className="text-[12px] font-medium text-ink-2">当前模型</div>
      <Card className="mt-1.5 flex items-center gap-3">
        {logoFor(data.ai.provider) ? (
          <img src={logoFor(data.ai.provider) as string} alt="" className="h-7 w-7 rounded-md object-contain" />
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13.5px]">
            {currentProviderLabel(data) || '未配置'} ·{' '}
            <span className="font-mono text-[12.5px]">
              {currentModel ? modelDisplayName(currentModel) : data.ai.model || '默认'}
            </span>
          </div>
          <div className="mt-0.5 text-[11.5px] text-ink-3">
            {data.ai.has_key ? '模型已就绪。' : '这家还没填 API Key，现在只能规则应答。'}
          </div>
        </div>
        <button
          type="button"
          onClick={() => current && open(current)}
          className="shrink-0 rounded-lg border border-line bg-panel px-3 py-1.5 text-[12.5px] text-ink-2 hover:bg-hover active:scale-95"
        >
          去配置
        </button>
      </Card>

      <div className="mt-6 flex items-center gap-2">
        <div className="text-[12px] font-medium text-ink-2">供应商（{data.providers.length}）</div>
        <div className="ml-auto flex items-center gap-1.5 rounded-lg border border-line bg-panel px-2 py-1">
          <Search className="h-3.5 w-3.5 text-ink-3" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索供应商或模型"
            className="w-[170px] bg-transparent text-[12px] focus:outline-none"
          />
        </div>
      </div>

      <div className="mt-2 overflow-hidden rounded-card border border-line bg-panel">
        {rows.length === 0 ? (
          <div className="px-4 py-8 text-center text-[12.5px] text-ink-3">没有匹配的供应商。</div>
        ) : (
          rows.map((p, i) => {
            const isOpen = p.id === openId;
            const isActive = p.id === data.ai.provider;
            return (
              <div key={p.id} className={cn(i > 0 && 'border-t border-line')}>
                <button
                  type="button"
                  onClick={() => (isOpen ? setOpenId('') : open(p))}
                  className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-hover"
                >
                  {logoFor(p.id) ? (
                    <img src={logoFor(p.id) as string} alt="" className="h-6 w-6 shrink-0 rounded-md object-contain" />
                  ) : (
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-ink-3 text-[11px] text-paper">
                      {shortProviderName(p.label, p.id).slice(0, 1)}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[13.5px] text-ink">{shortProviderName(p.label, p.id)}</span>
                      {isActive ? (
                        <span className="shrink-0 rounded bg-ok-soft px-1 py-px text-[10px] text-ok">使用中</span>
                      ) : null}
                      {(p.tags || []).slice(0, 2).map((t) => (
                        <span key={t} className="shrink-0 rounded border border-line px-1 py-px text-[10px] text-ink-3">
                          {t}
                        </span>
                      ))}
                    </span>
                    <span className="block truncate text-[11.5px] text-ink-3">
                      {p.models.length} 个模型 · {p.base_url || '手填地址'}
                    </span>
                  </span>
                  <span className={cn('shrink-0 text-[11.5px]', p.has_key ? 'text-ok' : 'text-warn')}>
                    {p.has_key ? '已配置 Key' : '未配置'}
                  </span>
                  <ChevronRight
                    className={cn('h-4 w-4 shrink-0 text-ink-3 transition-transform', isOpen && 'rotate-90')}
                  />
                </button>

                {isOpen ? (
                  <div className="border-t border-line bg-paper px-3.5 py-3.5">
                    {p.note ? <div className="mb-3 text-[11.5px] leading-5 text-ink-3">{p.note}</div> : null}

                    <div className="flex items-center gap-4">
                      <span className="w-[76px] shrink-0 text-[12.5px] text-ink-2">模型</span>
                      <select
                        value={model}
                        onChange={(e) => setModel(e.target.value)}
                        className="w-full max-w-[380px] rounded-lg border border-line bg-panel px-3 py-2 text-[13px] focus:border-accent focus:outline-none"
                      >
                        <option value="">（用该供应商的推荐默认模型）</option>
                        {p.models.map((m) => (
                          <option key={m.id} value={m.id} disabled={m.available === false}>
                            {modelDisplayName(m)}
                            {m.recommended ? ' · 推荐' : ''}
                            {m.available === false ? ' · 已退役' : ''}
                            {m.context_window ? ` · ${ctxLabel(m.context_window)}` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    {p.requires_manual_base_url || p.id === 'custom' ? (
                      <div className="mt-2 pl-[92px] text-[11.5px] text-ink-3">
                        自定义端点要自己填模型 ID：先在下面 Base URL 填地址，再把模型名写进「模型」里保存。
                      </div>
                    ) : null}

                    <div className="mt-3 flex items-center gap-4">
                      <span className="w-[76px] shrink-0 text-[12.5px] text-ink-2">API Key</span>
                      <div className="flex w-full max-w-[520px] items-center gap-2">
                        <input
                          type="password"
                          value={apiKey}
                          onChange={(e) => setApiKey(e.target.value)}
                          placeholder={
                            isActive && data.ai.has_key
                              ? `已配置 ${data.ai.key_masked} · 不填 = 保留，填了 = 覆盖`
                              : p.has_key
                                ? '这家已配过 Key · 不填 = 保留，填了 = 覆盖'
                                : '粘贴你的 API Key（sk-…）'
                          }
                          className="w-full min-w-0 rounded-lg border border-line bg-panel px-3 py-2 font-mono text-[12.5px] focus:border-accent focus:outline-none"
                        />
                        {p.key_url ? (
                          <a
                            href={p.key_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-line bg-panel px-2.5 py-2 text-[12px] text-accent transition-colors hover:bg-hover active:scale-95"
                          >
                            去官网申请 <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-4">
                      <span className="w-[76px] shrink-0 text-[12.5px] text-ink-2">Base URL</span>
                      <input
                        value={baseUrl}
                        onChange={(e) => setBaseUrl(e.target.value)}
                        placeholder={p.base_url ? `留空 = ${p.base_url}` : 'https://…/v1'}
                        className="w-full max-w-[520px] rounded-lg border border-line bg-panel px-3 py-2 font-mono text-[12.5px] focus:border-accent focus:outline-none"
                      />
                    </div>

                    <div className="mt-4 border-t border-line/70 pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <SaveRow
                          disabled={savingKind === 'model'}
                          onClick={() => {
                            const ai: Record<string, string> = { provider, model, base_url: baseUrl };
                            if (apiKey.trim()) ai.api_key = apiKey.trim();
                            void post('model', { ai }, '已保存，下一条消息生效。').then((ok) => {
                              if (ok) setApiKey('');
                            });
                          }}
                          saving={savingKind === 'model'}
                          msg={saveMsg}
                        />
                        <button
                          type="button"
                          disabled={testing}
                          onClick={() => void testConn()}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3.5 py-1.5 text-[12.5px] text-ink-2 transition-colors hover:bg-hover active:scale-95',
                            testing && 'opacity-60',
                          )}
                        >
                          {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
                          测试连接
                        </button>
                        {testMsg ? (
                          <span
                            className={cn(
                              'rounded-lg border px-2.5 py-1 text-[11.5px]',
                              testMsg.ok
                                ? 'border-ok-line bg-ok-soft text-ok'
                                : 'border-danger-line bg-danger-soft text-danger',
                            )}
                          >
                            {testMsg.text}
                          </span>
                        ) : null}
                        {p.docs_url ? (
                          <a
                            href={p.docs_url}
                            target="_blank"
                            rel="noreferrer"
                            className="ml-auto inline-flex items-center gap-1 text-[12px] text-ink-3 hover:text-ink-2"
                          >
                            官方文档 <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : null}
                      </div>
                      {isActive && data.ai.env_override ? (
                        <div className="mt-3 rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-[11.5px] text-danger">
                          环境变量 {data.ai.env_override} 正在生效，会覆盖这里保存的 Key。
                        </div>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </SectionShell>
  );
}

/* ---------------------------------------------------------------- 上下文 */

function ContextSection({
  data, post, savingKind, saveMsg,
}: {
  data: SettingsPayload;
  post: (kind: string, body: Record<string, unknown>, okText: string) => Promise<boolean>;
  savingKind: string;
  saveMsg: { ok: boolean; text: string } | null;
}) {
  const [warnAt, setWarnAt] = useState(Math.round((data.context?.warn_at ?? 0.65) * 100));
  const [compactAt, setCompactAt] = useState(Math.round((data.context?.compact_at ?? 0.8) * 100));
  const [keepRecent, setKeepRecent] = useState(data.context?.keep_recent ?? 8);
  return (
    <SectionShell title="上下文与压缩" desc="对话越长越接近模型上限。到阈值先提醒，再自动压缩。">
      <Card>
        <div className="grid grid-cols-3 gap-3">
          <label className="block">
            <span className="text-[12px] text-ink-2">提醒阈值（%）</span>
            <input
              type="number"
              min={6}
              max={98}
              value={warnAt}
              onChange={(e) => setWarnAt(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2 text-[13px] focus:border-accent focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-[12px] text-ink-2">自动压缩（%）</span>
            <input
              type="number"
              min={11}
              max={99}
              value={compactAt}
              onChange={(e) => setCompactAt(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2 text-[13px] focus:border-accent focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-[12px] text-ink-2">压缩后保留（条）</span>
            <input
              type="number"
              min={0}
              max={200}
              value={keepRecent}
              onChange={(e) => setKeepRecent(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2 text-[13px] focus:border-accent focus:outline-none"
            />
          </label>
        </div>
        <div className="mt-2 text-[11.5px] text-ink-3">提醒阈值必须小于自动压缩阈值（先提醒，后压缩）。</div>
        <SaveRow
          disabled={savingKind === 'context'}
          onClick={() =>
            void post(
              'context',
              { context: { warn_at: warnAt / 100, compact_at: compactAt / 100, keep_recent: keepRecent } },
              '已保存上下文策略。',
            )
          }
          saving={savingKind === 'context'}
          msg={saveMsg}
        />
      </Card>
    </SectionShell>
  );
}

/* ---------------------------------------------------------------- 权限 */

function SecuritySection({
  data, post, savingKind, saveMsg,
}: {
  data: SettingsPayload;
  post: (kind: string, body: Record<string, unknown>, okText: string) => Promise<boolean>;
  savingKind: string;
  saveMsg: { ok: boolean; text: string } | null;
}) {
  const closable = data.security?.confirm_closable || [];
  const currentMode: 'strict' | 'smart' | 'full' =
    data.security?.mode === 'strict' || data.security?.mode === 'smart' || data.security?.mode === 'full'
      ? data.security.mode
      : (data.security?.confirm_actions || []).length === 0
        ? 'full'
        : 'smart';
  const [mode, setMode] = useState<'strict' | 'smart' | 'full'>(currentMode);
  return (
    <SectionShell title="权限与安全" desc="决定哪些操作执行前需要你确认。硬底线永远要确认，不受这里影响。">
      <div className="grid grid-cols-3 gap-2.5">
        {[
          {
            id: 'strict' as const,
            t: '严格',
            d: '所有命令都要审批——包括 dir、ipconfig 这类只读命令。最稳，每一步都要点确认。',
          },
          {
            id: 'smart' as const,
            t: '智能（推荐）',
            d: '只读命令自动执行；删文件、装软件、改注册表、有副作用的命令先问你。',
          },
          {
            id: 'full' as const,
            t: '完全访问',
            d: '除「覆盖文件、批量改文件」硬底线外不再询问。适合你盯着屏幕的连续任务。',
          },
        ].map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={() => setMode(o.id)}
            className={cn(
              'rounded-card border bg-panel p-3.5 text-left transition-colors active:scale-[0.99]',
              mode === o.id ? 'border-accent shadow-card' : 'border-line hover:border-ink-3',
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-[13.5px] font-medium">{o.t}</span>
              {mode === o.id ? <Check className="h-4 w-4 text-accent" /> : null}
            </div>
            <div className="mt-1 text-[11.5px] leading-5 text-ink-3">{o.d}</div>
          </button>
        ))}
      </div>

      <Card className="mt-4">
        <div className="text-[12.5px] font-medium text-ink-2">永远需要确认（硬底线）</div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {['覆盖已有文件', '批量修改文件'].map((t) => (
            <span key={t} className="rounded-full border border-danger-line bg-danger-soft px-2.5 py-1 text-[11.5px] text-danger">
              {t}
            </span>
          ))}
        </div>
        <div className="mt-2 text-[11.5px] text-ink-3">
          这两类操作不可逆，开「完全访问」也不豁免。删除文件会进回收站，可以恢复。
        </div>
      </Card>

      <SaveRow
        disabled={savingKind === 'security'}
        onClick={() =>
          void post(
            'security',
            { security: { mode, confirm_actions: mode === 'full' ? [] : closable } },
            mode === 'strict'
              ? '已切换为严格：所有命令都会先问你。'
              : mode === 'smart'
                ? '已切换为智能：只读命令自动，危险操作先问。'
                : '已切换为完全访问。',
          )
        }
        saving={savingKind === 'security'}
        msg={saveMsg}
      />
    </SectionShell>
  );
}

/* ---------------------------------------------------------------- 通用 */

function SaveRow({
  onClick, saving, msg, disabled,
}: {
  onClick: () => void;
  saving: boolean;
  msg: { ok: boolean; text: string } | null;
  disabled?: boolean;
}) {
  return (
    <div className="mt-4 flex items-center gap-3">
      <button
        type="button"
        onClick={onClick}
        disabled={saving || disabled}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-accent-strong active:scale-[0.98]',
          (saving || disabled) && 'opacity-60',
        )}
      >
        {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
        保存
      </button>
      {msg ? (
        <span className={cn('text-[12px]', msg.ok ? 'text-ok' : 'text-danger')}>{msg.text}</span>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------- 导入 */

interface ImportSource {
  id: string;
  label: string;
  path: string;
  found: boolean;
  sessions: number;
  memory: boolean;
  skills: number;
  importable: boolean;
  note: string;
}

function ImportSection({ onImported }: { onImported?: () => void }) {
  const [sources, setSources] = useState<ImportSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [picked, setPicked] = useState<Record<string, { sessions: boolean; memory: boolean; skills: boolean }>>({});
  const [busy, setBusy] = useState('');
  const [report, setReport] = useState<{ ok: boolean; text: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/import/scan');
      const d = await r.json();
      if (d.ok) setSources(d.sources || []);
    } catch {
      setReport({ ok: false, text: '扫描接口连不上。' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const sel = (id: string) => picked[id] || { sessions: true, memory: true, skills: true };
  const toggle = (id: string, key: 'sessions' | 'memory' | 'skills') =>
    setPicked((p) => ({ ...p, [id]: { ...sel(id), [key]: !sel(id)[key] } }));

  const run = async (src: ImportSource) => {
    setBusy(src.id);
    setReport(null);
    try {
      const r = await fetch('/api/import/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: src.id, ...sel(src.id) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) {
        setReport({ ok: false, text: String(d.message || d.detail || '导入失败') });
        return;
      }
      const parts = [`导入会话 ${d.sessions} 个`];
      if (d.skills) parts.push(`技能 ${d.skills} 个`);
      if (d.memory) parts.push('记忆已并入档案');
      if (d.projects?.length) parts.push(`新建项目 ${d.projects.length} 个（${d.projects.map((p: { title: string }) => p.title).join('、')}）`);
      if (d.skipped) parts.push(`跳过 ${d.skipped} 项`);
      if (d.memory_note) parts.push(String(d.memory_note));
      setReport({ ok: true, text: `${parts.join('；')}。` });
      onImported?.();
      void load();
    } catch {
      setReport({ ok: false, text: '导入请求没发出去。' });
    } finally {
      setBusy('');
    }
  };

  return (
    <SectionShell title="导入本机 Agent" desc="把其他 Agent 已经攒下的会话、长期记忆和技能带进来。只读本地文件，不联网。">
      {loading ? (
        <Card className="flex items-center gap-2 text-[12.5px] text-ink-3">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> 正在扫描本机 Agent 数据…
        </Card>
      ) : (
        sources.map((src) => {
          const s = sel(src.id);
          return (
            <Card key={src.id} className="mt-2.5">
              <div className="flex items-center gap-2">
                <span className="text-[13.5px] font-medium">{src.label}</span>
                <span
                  className={cn(
                    'rounded-full border px-1.5 py-px text-[10px]',
                    src.found ? 'border-ok-line bg-ok-soft text-ok' : 'border-line text-ink-3',
                  )}
                >
                  {src.found ? '已检测到' : '未检测到'}
                </span>
                <span className="ml-auto truncate font-mono text-[10.5px] text-ink-3">{src.path}</span>
              </div>
              <div className="mt-1 text-[11.5px] leading-5 text-ink-3">{src.note}</div>
              {src.found ? (
                <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[12px] text-ink-2">
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={s.sessions} disabled={!src.sessions} onChange={() => toggle(src.id, 'sessions')} />
                    会话（{src.sessions}）
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={s.memory} disabled={!src.memory} onChange={() => toggle(src.id, 'memory')} />
                    长期记忆
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input type="checkbox" checked={s.skills} disabled={!src.skills} onChange={() => toggle(src.id, 'skills')} />
                    技能（{src.skills}）
                  </label>
                </div>
              ) : null}
              <div className="mt-3">
                <button
                  type="button"
                  disabled={!src.importable || busy === src.id}
                  onClick={() => void run(src)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-accent-strong active:scale-95',
                    (!src.importable || busy === src.id) && 'opacity-50',
                  )}
                >
                  {busy === src.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  开始导入
                </button>
              </div>
            </Card>
          );
        })
      )}
      {report ? (
        <div
          className={cn(
            'mt-3 rounded-lg border px-3 py-2 text-[12.5px]',
            report.ok ? 'border-ok-line bg-ok-soft text-ok' : 'border-danger-line bg-danger-soft text-danger',
          )}
        >
          {report.text}
        </div>
      ) : null}
    </SectionShell>
  );
}

/* ---------------------------------------------------------------- 外观 */

function AppearanceSection() {
  const [mode, setMode] = useState<ThemeMode>(() => readTheme());
  const [accent, setAccent] = useState<AccentId>(() => readAccent());

  const pickTheme = (m: ThemeMode) => {
    setMode(m);
    applyTheme(m, accent);
  };
  const pickAccent = (a: AccentId) => {
    setAccent(a);
    applyTheme(mode, a);
  };

  const previews: { id: ThemeMode; title: string; cls: string; bars: string[] }[] = [
    {
      id: 'light',
      title: '浅色',
      cls: 'border-[#e6e3da]',
      bars: ['bg-[#f1efe8]', 'bg-white', 'accent'],
    },
    {
      id: 'dark',
      title: '深色',
      cls: 'border-[#3c3c3c]',
      bars: ['bg-[#181818]', 'bg-[#252526]', 'accent'],
    },
    {
      id: 'system',
      title: '跟随系统',
      cls: 'border-line',
      bars: ['bg-gradient-to-r from-[#f1efe8] to-[#181818]', 'bg-gradient-to-r from-white to-[#252526]', 'accent'],
    },
  ];

  return (
    <SectionShell title="外观" desc="主题与强调色，选完立即生效。">
      <div className="text-[12px] font-medium text-ink-2">主题</div>
      <div className="mt-1.5 grid grid-cols-3 gap-2.5">
        {previews.map((p) => {
          const active = mode === p.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => pickTheme(p.id)}
              className={cn(
                'rounded-card border bg-panel p-3.5 text-left transition-colors active:scale-[0.99]',
                active ? 'border-accent shadow-card' : 'border-line hover:border-ink-3',
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-[13.5px] font-medium">{p.title}</span>
                {active ? <Check className="h-4 w-4 text-accent" /> : null}
              </div>
              <div className="mt-2.5 flex gap-1.5">
                {p.bars.map((b, i) =>
                  b === 'accent' ? (
                    <span key={i} className="h-8 flex-1 rounded bg-accent" />
                  ) : (
                    <span key={i} className={cn('h-8 flex-1 rounded border border-line', b)} />
                  ),
                )}
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-5 text-[12px] font-medium text-ink-2">强调色</div>
      <div className="mt-1.5 flex items-center gap-2.5">
        {(Object.keys(ACCENT_META) as AccentId[]).map((a) => {
          const active = accent === a;
          return (
            <button
              key={a}
              type="button"
              title={ACCENT_META[a].label}
              onClick={() => pickAccent(a)}
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-full border-2 transition-transform active:scale-95',
                active ? 'border-ink' : 'border-transparent hover:scale-105',
              )}
              style={{ background: ACCENT_META[a].color }}
            >
              {active ? <Check className="h-4 w-4 text-white" /> : null}
            </button>
          );
        })}
        <span className="ml-1 text-[11.5px] text-ink-3">当前：{ACCENT_META[accent].label}</span>
      </div>
    </SectionShell>
  );
}
