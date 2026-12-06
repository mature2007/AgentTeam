import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, Bot, Brain, Camera, Check, CopyCheck, ExternalLink, FileOutput, FileText, Folder,
  GitBranch, GitCompare, Globe, HardDrive, Images, ListChecks, ListTodo, Loader2, MonitorPlay,
  Network, Package, PackageCheck, Plug, Power, ScrollText, Search, ShieldAlert, ShieldCheck,
  Star, Stethoscope, Table2, Trash2, Truck, Wand2, X,
  type LucideIcon,
} from 'lucide-react';
import { siGithub, siSqlite } from 'simple-icons';
import { cn } from '@/lib/utils';

interface SkillItem {
  id: string;
  title: string;
  description: string;
  version: string;
  kind: string;
  builtin: boolean;
  triggers: string[];
}

interface RemoteSkill {
  name: string;
  title: string;
  url: string;
  web: string;
  stars: number;
  desc: string;
  lang: string;
  source: string;
}

interface AuditResult {
  source: string;
  desc?: string;
  kind?: string;
  subdir?: string;
  hard?: string[];
  warn?: string[];
  candidates?: { subdir: string; title: string; version?: string; triggers?: string[] }[];
}

interface McpPreset {
  name: string;
  label: string;
  why: string;
  needs_key: string;
  key_url: string;
  installed: boolean;
  runtime: string;
  installable: boolean;
  blocker: string;
  remedy: string;
  also: string;
}

interface PluginItem {
  id: string;
  name: string;
  kind: 'prompt' | 'code' | 'mcp';
  kind_label: string;
  description: string;
  version: string;
  author: string;
  triggers: string[];
  permissions: string[];
  builtin: boolean;
  user_disableable: boolean;
  default_on: boolean;
  on: boolean;
  ref: string;
  issues: string[];
  warnings: string[];
}

const uid = () => {
  try {
    return localStorage.getItem('wda_uid') || '';
  } catch {
    return '';
  }
};

const ICON_PALETTE = [
  ['#3a2a24', '#e8a87c'],
  ['#243a28', '#89d185'],
  ['#22334a', '#75beff'],
  ['#332a3a', '#c586c0'],
  ['#3a3424', '#ddb56b'],
  ['#223a38', '#4ec9b0'],
  ['#3a2424', '#f48771'],
  ['#2a2a3a', '#9db7ff'],
] as const;

function iconColor(key: string) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return ICON_PALETTE[h % ICON_PALETTE.length];
}

/** 按技能名字匹配专属类别图标（内置技能没有品牌 logo，用语义图标）。 */
const SKILL_ICONS: [RegExp, LucideIcon][] = [
  [/git/i, GitBranch],
  [/todo/i, ListTodo],
  [/依赖/, PackageCheck],
  [/周报/, FileText],
  [/大文件/, HardDrive],
  [/截图/, Camera],
  [/开机/, Power],
  [/快递/, Truck],
  [/批处理/, Images],
  [/提示词/, Wand2],
  [/格式转换/, FileOutput],
  [/日志/, ScrollText],
  [/清理/, Trash2],
  [/体检/, Stethoscope],
  [/端口/, Network],
  [/表格/, Table2],
  [/进程/, Activity],
  [/配置对比/, GitCompare],
  [/重复文件/, CopyCheck],
  [/ABB|UR5e|发那科|库卡|高擎|机器人/, Bot],
];

function skillLucide(s: { id: string; title: string }): LucideIcon | null {
  const text = `${s.id} ${s.title}`;
  for (const [re, icon] of SKILL_ICONS) if (re.test(text)) return icon;
  return null;
}

/** MCP 预置的品牌 logo（Simple Icons，CC0）与语义图标。 */
const MCP_BRANDS: Record<string, { path: string; color: string }> = {
  GitHub: { path: siGithub.path, color: '#181717' },
  SQLite: { path: siSqlite.path, color: '#003B57' },
};

function mcpLucide(label: string): LucideIcon {
  if (label.includes('Playwright')) return MonitorPlay;
  if (label.includes('文件系统')) return Folder;
  if (label.includes('网页抓取')) return Globe;
  if (label.includes('记忆')) return Brain;
  if (label.includes('顺序思考')) return ListChecks;
  return Plug;
}

/** GitHub/Gitee 仓库 owner 的真实头像；取不到时回退彩色首字块。 */
function ownerAvatar(web: string): string {
  try {
    const u = new URL(web);
    const owner = u.pathname.split('/').filter(Boolean)[0] || '';
    if (!owner) return '';
    if (u.hostname.includes('github.com')) return `https://github.com/${owner}.png?size=80`;
    if (u.hostname.includes('gitee.com')) return `https://gitee.com/${owner}.png`;
    return '';
  } catch {
    return '';
  }
}

function RemoteIcon({ web, name }: { web: string; name: string }) {
  const [failed, setFailed] = useState(false);
  const src = ownerAvatar(web);
  const [bg, fg] = iconColor(name);
  if (!src || failed) {
    return (
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[14px] font-semibold"
        style={{ background: bg, color: fg }}
      >
        {name.slice(0, 1).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-9 w-9 shrink-0 rounded-lg border border-line bg-panel object-cover"
    />
  );
}

export function MarketView({ onNotice }: { onNotice: (t: string) => void }) {
  const [tab, setTab] = useState<'installed' | 'search' | 'mcp' | 'plugins'>('installed');
  const [skills, setSkills] = useState<SkillItem[]>([]);
  const [presets, setPresets] = useState<{ q: string; label: string }[]>([]);
  const [q, setQ] = useState('');
  const [source, setSource] = useState<'github' | 'gitee'>('github');
  const [results, setResults] = useState<RemoteSkill[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [srcInput, setSrcInput] = useState('');
  const [showSrc, setShowSrc] = useState(false);
  const [preview, setPreview] = useState<{ source: string; message: string; ok: boolean; audit: AuditResult | null } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [mcp, setMcp] = useState<McpPreset[]>([]);
  const [mcpBusy, setMcpBusy] = useState('');
  const [plugins, setPlugins] = useState<PluginItem[]>([]);
  const [pluginsLoading, setPluginsLoading] = useState(false);
  const [pluginBusy, setPluginBusy] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmDel, setConfirmDel] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ active: boolean; add: boolean }>({ active: false, add: true });

  const toggleSelect = (id: string, add?: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      const shouldAdd = add ?? !next.has(id);
      if (shouldAdd) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  const startDrag = (s: SkillItem) => {
    if (s.builtin) return;
    const add = !selected.has(s.id);
    dragRef.current = { active: true, add };
    setDragging(true);
    toggleSelect(s.id, add);
  };
  const enterDrag = (s: SkillItem) => {
    if (!dragRef.current.active || s.builtin) return;
    toggleSelect(s.id, dragRef.current.add);
  };

  useEffect(() => {
    const up = () => {
      dragRef.current.active = false;
      setDragging(false);
    };
    window.addEventListener('mouseup', up);
    return () => window.removeEventListener('mouseup', up);
  }, []);

  const deleteSelected = async () => {
    const ids = [...selected];
    if (!ids.length) return;
    try {
      const r = await fetch('/api/skills/uninstall', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: uid(), ids }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) {
        onNotice(String(d.detail || '删除失败'));
        return;
      }
      const removed = (d.removed || []).length;
      const failed = (d.failed || []) as { id: string; note: string }[];
      if (failed.length) {
        onNotice(`已删 ${removed} 个；${failed.length} 个没删成：${failed[0]?.note || ''}`);
      } else {
        onNotice(`已删除 ${removed} 个技能。`);
      }
      setSelected(new Set());
      setConfirmDel(false);
      await loadMarket();
      await loadPlugins();
    } catch {
      onNotice('删除请求没发出去。');
    }
  };

  const loadMarket = useCallback(async () => {
    try {
      const r = await fetch(`/api/skills/market?uid=${encodeURIComponent(uid())}`);
      const d = await r.json();
      if (d.ok) {
        setSkills(d.items || []);
        setPresets(d.presets || []);
      }
    } catch {
      onNotice('技能市场接口连不上。');
    }
  }, [onNotice]);

  const loadMcp = useCallback(async () => {
    try {
      const r = await fetch(`/api/mcp/presets?uid=${encodeURIComponent(uid())}`);
      const d = await r.json();
      if (d.ok) setMcp(d.presets || []);
    } catch {
      onNotice('MCP 预置读不到。');
    }
  }, [onNotice]);

  const loadPlugins = useCallback(async () => {
    setPluginsLoading(true);
    try {
      const r = await fetch('/api/plugins');
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.ok === false) {
        onNotice(String(d.detail || '插件清单读不到。'));
        return;
      }
      setPlugins((d.items || []) as PluginItem[]);
    } catch {
      onNotice('插件清单接口连不上。');
    } finally {
      setPluginsLoading(false);
    }
  }, [onNotice]);

  const togglePlugin = async (p: PluginItem) => {
    if (!p.user_disableable) {
      onNotice('内置能力是主流程，不能关闭。');
      return;
    }
    setPluginBusy(p.id);
    try {
      const isMcp = p.kind === 'mcp';
      const r = await fetch(isMcp ? '/api/mcp/toggle' : '/api/plugins/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isMcp
            ? { uid: uid(), name: p.ref || p.id.replace(/^mcp\./, ''), enabled: !p.on }
            : { id: p.id, on: !p.on },
        ),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.ok === false) {
        onNotice(String(d.detail || '开关失败'));
        return;
      }
      onNotice(`${p.name} 已${p.on ? '停用' : '启用'}。`);
      await loadPlugins();
      if (isMcp) await loadMcp();
    } catch {
      onNotice('开关请求没发出去。');
    } finally {
      setPluginBusy('');
    }
  };

  useEffect(() => {
    void loadMarket();
    void loadMcp();
    void loadPlugins();
  }, [loadMarket, loadMcp, loadPlugins]);

  const runSearch = async (keyword?: string) => {
    const query = (keyword ?? q).trim();
    if (!query) return;
    setQ(query);
    setTab('search');
    setSearching(true);
    setSearchError('');
    try {
      const r = await fetch(
        `/api/skills/search?uid=${encodeURIComponent(uid())}&q=${encodeURIComponent(query)}&source=${source}&limit=24`,
      );
      const d = await r.json();
      if (!d.ok) {
        setSearchError(String(d.detail || d.error || '搜索失败'));
        setResults([]);
        return;
      }
      setResults(d.items || []);
      if (d.presets?.length) setPresets(d.presets);
    } catch {
      setSearchError('搜索请求没发出去，检查网络。');
    } finally {
      setSearching(false);
    }
  };

  const openPreview = async (src: string) => {
    if (!src.trim() || previewing) return;
    setPreviewing(true);
    try {
      const r = await fetch('/api/skills/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: uid(), source: src.trim() }),
      });
      const d = await r.json().catch(() => ({}));
      setPreview({
        source: src.trim(),
        message: String(d.message || (r.ok ? '审计完成' : d.detail || '预览失败')),
        ok: !!d.ok,
        audit: d.audit || null,
      });
    } catch {
      onNotice('预览请求没发出去。');
    } finally {
      setPreviewing(false);
    }
  };

  const confirmInstall = async () => {
    if (!preview || installing) return;
    setInstalling(true);
    try {
      const r = await fetch('/api/skills/install', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: uid(),
          source: preview.source,
          subdir: preview.audit?.candidates?.length === 1 ? preview.audit.candidates[0].subdir : undefined,
          confirm: true,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) {
        onNotice(String(d.message || d.detail || '安装失败'));
        return;
      }
      // 装完必须告诉用户「怎么唤醒它」——否则就是「装是装上了，对话里用不了」。
      const msg = String(d.message || '安装完成。');
      const items = (d.snapshot?.items || []) as { title?: string; triggers?: string[] }[];
      const hit = items.find((x) => x.title && msg.includes(String(x.title)) && (x.triggers || []).length);
      const trig = (hit?.triggers || []).slice(0, 3).map((t) => `「${t}」`).join('、');
      onNotice(trig ? `${msg} 对话里说${trig}就能用。` : msg);
      setPreview(null);
      await loadMarket();
      await loadPlugins();
      setTab('installed');
    } catch {
      onNotice('安装请求没发出去。');
    } finally {
      setInstalling(false);
    }
  };

  const mcpAction = async (preset: McpPreset, action: 'install' | 'toggle') => {
    setMcpBusy(preset.name);
    try {
      const body =
        action === 'install'
          ? { uid: uid(), name: preset.name }
          : { uid: uid(), name: preset.name, on: !preset.installed };
      const r = await fetch(`/api/mcp/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) {
        onNotice(String(d.detail || d.message || '操作失败'));
        return;
      }
      onNotice(action === 'install' ? '已安装并启用。' : '开关已切换。');
      await loadMcp();
      await loadPlugins();
    } catch {
      onNotice('MCP 请求没发出去。');
    } finally {
      setMcpBusy('');
    }
  };

  const installedCount = useMemo(() => skills.length, [skills]);
  const skillPluginOn = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const p of plugins) {
      if (p.id.startsWith('skill.')) map.set(p.id.slice(6), p.on);
    }
    return map;
  }, [plugins]);
  const pluginGroups = useMemo(() => ([
    {
      key: 'builtin', label: '内置能力', hint: '代码 / 聊天 / 办公，主流程，不可关闭',
      icon: Bot, items: plugins.filter((p) => p.id.startsWith('builtin.')),
    },
    {
      key: 'skill', label: '技能插件', hint: '提示词或代码技能；关闭后不再自动注入',
      icon: Wand2, items: plugins.filter((p) => p.id.startsWith('skill.')),
    },
    {
      key: 'mcp', label: 'MCP 插件', hint: '外部 server；开关立即生效',
      icon: Plug, items: plugins.filter((p) => p.kind === 'mcp'),
    },
  ]), [plugins]);

  const tabBtn = (id: typeof tab, label: string, count?: number) => (
    <button
      key={id}
      type="button"
      onClick={() => setTab(id)}
      className={cn(
        'rounded-md px-3 py-1.5 text-[12.5px] transition-colors active:scale-95',
        tab === id
          ? 'bg-panel font-medium text-ink shadow-sm'
          : 'text-ink-2 hover:text-ink',
      )}
    >
      {label}
      {typeof count === 'number' ? <span className="ml-1.5 text-[11px] text-ink-3">{count}</span> : null}
    </button>
  );

  return (
    <div className="mx-auto flex h-full w-full max-w-[980px] flex-col px-7 py-6">
      <div className="flex items-end gap-3">
        <div>
          <h1 className="text-[18px] font-semibold leading-7 tracking-tight">技能市场</h1>
          <p className="mt-0.5 text-[12px] text-ink-3">装了哪些、能干什么、从哪来，全部可查。</p>
        </div>
        <div className="flex-1" />
        <div className="flex items-center gap-0.5 rounded-lg border border-line bg-active p-0.5">
          {tabBtn('installed', '已安装', installedCount)}
          {tabBtn('search', '搜索仓库')}
          {tabBtn('mcp', 'MCP 工具', mcp.length || undefined)}
          {tabBtn('plugins', '插件市场', plugins.length || undefined)}
        </div>
      </div>

      {tab !== 'plugins' ? (
        <>
      <div className="mt-3.5 flex items-center gap-2">
        <div className="flex flex-1 items-center gap-2 rounded-xl border border-line bg-panel px-3 py-2 shadow-sm focus-within:border-accent">
          <Search className="h-4 w-4 shrink-0 text-ink-3" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) void runSearch();
            }}
            placeholder="搜索技能仓库…"
            className="w-full min-w-0 bg-transparent font-sans text-[13px] focus:outline-none"
          />
          <div className="flex shrink-0 overflow-hidden rounded-md border border-line text-[11px]">
            {(['github', 'gitee'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSource(s)}
                className={cn('px-2 py-0.5 transition-colors', source === s ? 'bg-active text-ink' : 'bg-panel text-ink-3 hover:text-ink-2')}
              >
                {s === 'github' ? 'GitHub' : 'Gitee'}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void runSearch()}
            disabled={searching || !q.trim()}
            className={cn(
              'inline-flex shrink-0 items-center gap-1 rounded-md bg-accent px-3 py-1.5 text-[12px] font-medium text-white hover:bg-accent-strong active:scale-95',
              (searching || !q.trim()) && 'opacity-50',
            )}
          >
            {searching ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
            搜索
          </button>
        </div>
        <button
          type="button"
          onClick={() => setShowSrc((v) => !v)}
          className={cn(
            'shrink-0 rounded-lg border px-2.5 py-2 text-[12px] transition-colors active:scale-95',
            showSrc ? 'border-accent bg-danger-soft text-accent' : 'border-line bg-panel text-ink-2 hover:bg-hover',
          )}
        >
          从链接安装
        </button>
      </div>

      {showSrc ? (
        <div className="mt-2 flex items-center gap-2">
          <input
            value={srcInput}
            onChange={(e) => setSrcInput(e.target.value)}
            placeholder="https://github.com/owner/repo/tree/main/skills/xxx 或 skill.zip 或 D:\skills\我的技能"
            className="min-w-0 flex-1 rounded-lg border border-line bg-panel px-3 py-2 font-mono text-[11.5px] focus:border-accent focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void openPreview(srcInput)}
            disabled={previewing || !srcInput.trim()}
            className={cn(
              'shrink-0 rounded-lg border border-line bg-panel px-3 py-2 text-[12px] text-ink-2 hover:bg-hover active:scale-95',
              (previewing || !srcInput.trim()) && 'opacity-50',
            )}
          >
            预览审计
          </button>
        </div>
      ) : null}
        </>
      ) : null}

      <div className="mt-3 flex-1 overflow-y-auto pb-4">
        {tab === 'installed' ? (
          <div className={cn(dragging && 'select-none')}>
            <button
              type="button"
              onClick={() => setTab('plugins')}
              className="mb-2 flex w-full items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-left text-[11.5px] text-ink-3 transition-colors hover:bg-hover"
            >
              <Package className="h-3.5 w-3.5 text-accent" />
              <span>插件市场：统一启停内置能力、技能与 MCP</span>
              <span className="ml-auto shrink-0 text-accent">打开 →</span>
            </button>
            {selected.size > 0 ? (
              <div className="mb-2 flex items-center gap-2 rounded-lg border border-accent/40 bg-accent-soft px-3 py-1.5 text-[12px] text-ink">
                已选 <b className="tabular-nums">{selected.size}</b> 项
                <button
                  type="button"
                  onClick={() => {
                    const external = skills.filter((x) => !x.builtin).map((x) => x.id);
                    setSelected(new Set(external));
                  }}
                  className="ml-2 rounded border border-line bg-panel px-2 py-0.5 text-[11.5px] text-ink-2 hover:bg-hover"
                >
                  全选外部
                </button>
                <button
                  type="button"
                  onClick={() => setSelected(new Set())}
                  className="rounded border border-line bg-panel px-2 py-0.5 text-[11.5px] text-ink-2 hover:bg-hover"
                >
                  取消选择
                </button>
                <div className="flex-1" />
                <button
                  type="button"
                  onClick={() => setConfirmDel(true)}
                  className="inline-flex items-center gap-1 rounded-md bg-danger px-2.5 py-1 text-[11.5px] font-medium text-white hover:opacity-90"
                >
                  <Trash2 className="h-3 w-3" /> 删除所选
                </button>
              </div>
            ) : null}
            <div className="overflow-hidden rounded-xl border border-line bg-panel">
              {([
                ['外部安装', skills.filter((s) => !s.builtin)],
                ['内置', skills.filter((s) => s.builtin)],
              ] as [string, SkillItem[]][]).map(([label, list]) =>
                list.length ? (
                  <div key={label}>
                    <div className="flex items-center gap-2 border-b border-line/70 bg-panel px-4 py-1.5 text-[11px] text-ink-3">
                      {label}
                      <span className="text-ink-3/70">{list.length}</span>
                      {label === '外部安装' ? (
                        <button
                          type="button"
                          onClick={() => {
                            const external = skills.filter((x) => !x.builtin).map((x) => x.id);
                            setSelected(new Set(external));
                          }}
                          className="ml-auto text-[11px] text-ink-3 hover:text-ink-2 hover:underline"
                        >
                          全选
                        </button>
                      ) : null}
                    </div>
                    <div className="divide-y divide-line/70">
                      {list.map((s) => {
                        const [bg, fg] = iconColor(s.id);
                        const SkillIcon = skillLucide(s);
                        const picked = selected.has(s.id);
                        return (
                          <div
                            key={s.id}
                            onMouseDown={() => startDrag(s)}
                            onMouseEnter={() => enterDrag(s)}
                            title={s.builtin ? '内置技能不能删' : '点击或拖动多选，选中后可批量删除'}
                            className={cn(
                              'group flex cursor-default items-center gap-3 px-3 py-2.5 transition-colors',
                              picked ? 'bg-accent-soft' : 'hover:bg-hover',
                              s.builtin && 'opacity-90',
                            )}
                          >
                            <span
                              className={cn(
                                'flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                                s.builtin
                                  ? 'border-line bg-paper text-transparent'
                                  : picked
                                    ? 'border-accent bg-accent text-white'
                                    : 'border-line-strong bg-panel',
                              )}
                            >
                              <Check className="h-3 w-3" strokeWidth={3} />
                            </span>
                            <span
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[14px] font-semibold"
                              style={{ background: bg, color: fg }}
                            >
                              {SkillIcon ? <SkillIcon className="h-[18px] w-[18px]" strokeWidth={1.8} /> : s.title.slice(0, 1)}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="truncate text-[13px] font-medium">{s.title}</span>
                                {s.builtin ? (
                                  <span className="shrink-0 rounded-full border border-line px-1.5 py-px text-[10px] text-ink-3">内置</span>
                                ) : (
                                  <span className="shrink-0 rounded-full border border-ok-line bg-ok-soft px-1.5 py-px text-[10px] text-ok">外部安装</span>
                                )}
                                {skillPluginOn.get(s.id) === false ? (
                                  <span className="shrink-0 rounded-full border border-line bg-paper px-1.5 py-px text-[10px] text-ink-3">已停用</span>
                                ) : null}
                              </div>
                              <div className="mt-0.5 line-clamp-1 text-[11.5px] text-ink-3">{s.description}</div>
                            </div>
                            <div className="hidden shrink-0 items-center gap-1 md:flex">
                              {s.triggers.slice(0, 2).map((t) => (
                                <span key={t} className="rounded-full bg-active px-2 py-0.5 text-[10.5px] text-ink-3">
                                  {t}
                                </span>
                              ))}
                            </div>
                            <span className="w-14 shrink-0 text-right font-mono text-[10.5px] text-ink-3">v{s.version}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null,
              )}
              {!skills.length ? <div className="py-12 text-center text-[12.5px] text-ink-3">还没有装任何技能。</div> : null}
            </div>
            {!selected.size ? (
              <div className="mt-1.5 text-[11px] text-ink-3">提示：按住鼠标拖动可以连续框选多个，然后一次删掉。</div>
            ) : null}
          </div>
        ) : null}

        {tab === 'search' ? (
          <>
            <div className="mb-2.5 flex flex-wrap gap-1.5">
              {presets.map((p) => (
                <button
                  key={p.q}
                  type="button"
                  onClick={() => void runSearch(p.q)}
                  className="rounded-full border border-line bg-panel px-2.5 py-1 text-[11.5px] text-ink-2 transition-colors hover:border-ink-3 hover:bg-hover active:scale-95"
                >
                  {p.label}
                </button>
              ))}
            </div>
            {searchError ? (
              <div className="rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-[12.5px] text-danger">{searchError}</div>
            ) : null}
            <div className="divide-y divide-line/70 overflow-hidden rounded-xl border border-line bg-panel">
              {results.map((s) => {
                return (
                  <div key={s.web} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-hover">
                    <RemoteIcon web={s.web} name={s.name} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[13.5px] font-medium">{s.title}</span>
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-active px-1.5 py-px text-[10.5px] text-ink-3">
                          <Star className="h-2.5 w-2.5" /> {s.stars?.toLocaleString()}
                        </span>
                      </div>
                      <div className="mt-0.5 line-clamp-1 text-[11.5px] text-ink-3">{s.desc}</div>
                    </div>
                    <span className="hidden shrink-0 rounded-full border border-line px-2 py-0.5 text-[10.5px] text-ink-3 sm:inline">
                      {s.lang || '仓库'}
                    </span>
                    <a href={s.web} target="_blank" rel="noreferrer" className="shrink-0 text-[12px] text-accent hover:underline">
                      打开
                    </a>
                    <button
                      type="button"
                      onClick={() => void openPreview(s.url)}
                      className="shrink-0 rounded-lg bg-accent px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-accent-strong active:scale-95"
                    >
                      预览安装
                    </button>
                  </div>
                );
              })}
            </div>
            {!results.length && !searching && !searchError ? (
              <div className="py-12 text-center text-[12.5px] text-ink-3">输入关键词搜索，或点上面的常用词。</div>
            ) : null}
            {searching ? (
              <div className="py-8 text-center text-[12.5px] text-ink-3">
                <Loader2 className="mr-1 inline h-3.5 w-3.5 animate-spin" /> 正在搜索…
              </div>
            ) : null}
          </>
        ) : null}

        {tab === 'mcp' ? (
          <div className="divide-y divide-line/70 overflow-hidden rounded-xl border border-line bg-panel">
            {mcp.map((p) => {
              const brand = MCP_BRANDS[p.label];
              const Icon = mcpLucide(p.label);
              return (
                <div key={p.name} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-hover">
                  <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-panel">
                    {brand ? (
                      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill={brand.color} aria-hidden="true">
                        <path d={brand.path} />
                      </svg>
                    ) : (
                      <Icon className="h-[18px] w-[18px] text-ink-2" strokeWidth={1.8} />
                    )}
                    <span
                      className={cn(
                        'absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-panel',
                        p.installed ? 'bg-ok' : p.installable ? 'bg-ink-3' : 'bg-danger-line',
                      )}
                      title={p.installed ? '已启用' : p.installable ? '未启用' : '环境不满足'}
                    />
                  </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[13.5px] font-medium">{p.label}</span>
                    <span className="rounded-full border border-line px-1.5 py-px text-[10px] text-ink-3">{p.runtime}</span>
                    {p.installed ? (
                      <span className="rounded-full border border-ok-line bg-ok-soft px-1.5 py-px text-[10px] text-ok">
                        已启用
                      </span>
                    ) : null}
                    {p.needs_key ? (
                      <a href={p.key_url} target="_blank" rel="noreferrer" className="text-[10.5px] text-accent hover:underline">
                        需要 {p.needs_key}
                      </a>
                    ) : null}
                  </div>
                  <div className="mt-0.5 line-clamp-1 text-[11.5px] text-ink-3">
                    {p.why}
                    {p.blocker ? <span className="ml-2 text-danger">{p.blocker} {p.remedy}</span> : null}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={mcpBusy === p.name || (!p.installable && !p.installed)}
                  onClick={() => void mcpAction(p, p.installed ? 'toggle' : 'install')}
                  className={cn(
                    'shrink-0 rounded-lg px-3 py-1.5 text-[11.5px] font-medium transition-colors active:scale-95',
                    p.installed
                      ? 'border border-line bg-panel text-ink-2 hover:bg-hover'
                      : 'bg-accent text-white hover:bg-accent-strong',
                    (mcpBusy === p.name || (!p.installable && !p.installed)) && 'opacity-50',
                  )}
                >
                  {mcpBusy === p.name ? '处理中…' : p.installed ? '关闭' : '装上并开启'}
                </button>
              </div>
              );
            })}
          </div>
        ) : null}

        {tab === 'plugins' ? (
          <div>
            <div className="mb-2.5 flex flex-wrap items-center gap-2 text-[11.5px] text-ink-3">
              <span>插件 = 内置能力 + 技能 + MCP。技能停用后不再自动注入，MCP 开关立即生效。</span>
              <button
                type="button"
                onClick={() => void loadPlugins()}
                className="ml-auto rounded-md border border-line bg-panel px-2 py-0.5 text-[11px] text-ink-2 hover:bg-hover"
              >
                刷新
              </button>
            </div>

            {pluginsLoading && !plugins.length ? (
              <div className="py-12 text-center text-[12.5px] text-ink-3">
                <Loader2 className="mr-1 inline h-3.5 w-3.5 animate-spin" /> 正在读取插件清单…
              </div>
            ) : null}

            <div className="space-y-3">
              {pluginGroups.map((g) => {
                const GroupIcon = g.icon;
                return (g.items.length || g.key === 'mcp') ? (
                  <div key={g.key} className="overflow-hidden rounded-xl border border-line bg-panel">
                    <div className="flex flex-wrap items-center gap-2 border-b border-line/70 bg-panel px-4 py-1.5 text-[11px] text-ink-3">
                      <GroupIcon className="h-3.5 w-3.5" />
                      <span className="font-medium text-ink-2">{g.label}</span>
                      <span>{g.items.length}</span>
                      <span className="text-ink-3/70">{g.hint}</span>
                    </div>
                    <div className="divide-y divide-line/70">
                      {g.items.map((p) => {
                        const [bg, fg] = iconColor(p.id);
                        const risky = !p.builtin && (
                          p.issues.length > 0
                          || p.permissions.some((x) => ['fs.write', 'shell', 'process', 'screen'].includes(x))
                        );
                        const notes = [...p.issues, ...p.warnings].slice(0, 3);
                        return (
                          <div key={p.id} className="flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-hover">
                            <span
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                              style={{ background: bg, color: fg }}
                            >
                              <GroupIcon className="h-[18px] w-[18px]" strokeWidth={1.8} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate text-[13px] font-medium">{p.name}</span>
                                <span className="rounded-full border border-line px-1.5 py-px text-[10px] text-ink-3">{p.kind_label}</span>
                                {p.builtin ? (
                                  <span className="rounded-full border border-line px-1.5 py-px text-[10px] text-ink-3">内置</span>
                                ) : null}
                                {risky ? (
                                  <span
                                    title={notes.join('\n') || '会碰写文件、命令、进程或屏幕'}
                                    className="inline-flex items-center gap-0.5 rounded-full border border-warn/30 px-1.5 py-px text-[10px] text-warn"
                                  >
                                    <ShieldAlert className="h-2.5 w-2.5" /> 需留意
                                  </span>
                                ) : null}
                              </div>
                              <div className="mt-0.5 line-clamp-1 text-[11.5px] text-ink-3">{p.description || '没有说明。'}</div>
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                {p.triggers.slice(0, 3).map((t) => (
                                  <span key={t} className="rounded-full bg-active px-1.5 py-px text-[10px] text-ink-3">{t}</span>
                                ))}
                                {p.permissions.slice(0, 4).map((perm) => (
                                  <span key={perm} className="inline-flex items-center gap-0.5 rounded-full border border-line px-1.5 py-px text-[10px] text-ink-3">
                                    <ShieldCheck className="h-2.5 w-2.5" />{perm}
                                  </span>
                                ))}
                              </div>
                            </div>
                            <div className="shrink-0">
                              {p.user_disableable ? (
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={p.on}
                                  disabled={pluginBusy === p.id}
                                  onClick={() => void togglePlugin(p)}
                                  title={p.on ? '停用' : '启用'}
                                  className={cn(
                                    'relative h-5 w-9 rounded-full transition-colors',
                                    p.on ? 'bg-accent' : 'bg-active',
                                    pluginBusy === p.id && 'opacity-50',
                                  )}
                                >
                                  <span
                                    className={cn(
                                      'absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-[left]',
                                      p.on ? 'left-[18px]' : 'left-0.5',
                                    )}
                                  />
                                </button>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[10.5px] text-ink-3">
                                  <ShieldCheck className="h-3 w-3" /> 主流程
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      {!g.items.length && g.key === 'mcp' ? (
                        <div className="flex flex-wrap items-center gap-2 px-4 py-4 text-[11.5px] text-ink-3">
                          还没有安装 MCP server。
                          <button type="button" onClick={() => setTab('mcp')} className="text-accent hover:underline">
                            去 MCP 工具装一个 →
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ) : null;
              })}
            </div>

            {!pluginsLoading && !plugins.length ? (
              <div className="py-12 text-center text-[12.5px] text-ink-3">插件清单还没加载出来。</div>
            ) : null}
          </div>
        ) : null}
      </div>

      {confirmDel ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-6" onClick={() => setConfirmDel(false)}>
          <div
            className="w-full max-w-[400px] rounded-xl border border-line bg-paper p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-[14px] font-medium text-ink">删除选中的 {selected.size} 个技能？</div>
            <div className="mt-1.5 text-[12px] leading-5 text-ink-3">
              技能目录会被删除，<span className="font-medium text-danger">不可恢复</span>；内置技能不受影响。
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDel(false)}
                className="rounded-md border border-line bg-panel px-3 py-1.5 text-[12.5px] text-ink-2 hover:bg-hover"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void deleteSelected()}
                className="rounded-md bg-danger px-3 py-1.5 text-[12.5px] font-medium text-white hover:opacity-90"
              >
                删除
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {preview ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-6" onClick={() => setPreview(null)}>
          <div
            className="w-full max-w-[600px] rounded-2xl border border-line bg-paper p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2">
              {preview.ok ? <ShieldCheck className="h-5 w-5 text-ok" /> : <ShieldAlert className="h-5 w-5 text-danger" />}
              <h3 className="text-[18px]">安装前审计</h3>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="ml-auto flex h-7 w-7 items-center justify-center rounded-lg text-ink-3 hover:bg-bubble active:scale-95"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2 font-mono text-[11.5px] break-all text-ink-3">{preview.source}</div>
            <div className={cn('mt-2 rounded-lg px-3 py-2 text-[12.5px]', preview.ok ? 'border border-ok-line bg-ok-soft text-ok' : 'border border-danger-line bg-danger-soft text-danger')}>
              {preview.message}
            </div>
            {preview.audit?.hard?.length ? (
              <div className="mt-2">
                <div className="text-[11.5px] font-medium text-danger">硬拦项（不能安装）</div>
                <ul className="mt-1 list-inside list-disc text-[12px] text-danger">
                  {preview.audit.hard.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {preview.audit?.warn?.length ? (
              <div className="mt-2">
                <div className="text-[11.5px] font-medium text-ink-2">提醒项</div>
                <ul className="mt-1 list-inside list-disc text-[12px] text-ink-2">
                  {preview.audit.warn.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {preview.audit?.candidates && preview.audit.candidates.length > 1 ? (
              <div className="mt-2 text-[11.5px] text-ink-2">
                仓库里有 {preview.audit.candidates.length} 个技能，安装时默认选第一个，可稍后在命令行指定子目录。
              </div>
            ) : null}
            {preview.audit?.candidates?.length === 1 && (preview.audit.candidates[0].triggers || []).length ? (
              <div className="mt-2 rounded-lg border border-line bg-panel px-3 py-2 text-[11.5px] text-ink-2">
                装好后在对话里说{' '}
                {(preview.audit.candidates[0].triggers || []).slice(0, 4).map((t) => `「${t}」`).join('、')}
                {' '}就会自动加载它。
              </div>
            ) : null}
            <div className="mt-3.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void confirmInstall()}
                disabled={installing || !preview.ok}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-[13px] font-medium text-white hover:bg-accent-strong active:scale-[0.98]',
                  (installing || !preview.ok) && 'opacity-50',
                )}
              >
                {installing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Package className="h-3.5 w-3.5" />}
                确认安装
              </button>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="rounded-lg border border-line bg-panel px-3 py-2 text-[13px] text-ink-2 hover:bg-hover active:scale-95"
              >
                取消
              </button>
              {!preview.ok ? <span className="text-[11.5px] text-ink-3">有问题时不允许安装。</span> : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
