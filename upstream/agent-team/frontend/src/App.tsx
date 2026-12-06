import { useCallback, useEffect, useRef, useState } from 'react';
import { AssistantRuntimeProvider } from '@assistant-ui/react';
import { ChevronDown, Users, Store, Settings as SettingsIcon, Info, ListTree } from 'lucide-react';
import { ActivityPanel } from '@/components/ActivityPanel';
import { ClaudeThread } from '@/claude/ClaudeThread';
import { MarketView } from '@/components/MarketView';
import { SettingsView, type SettingsSectionId } from '@/components/SettingsView';
import { Sidebar, type AppView, type ScheduleItem, type SessionItem } from '@/components/Sidebar';
import { useAgent } from '@/hooks/useAgent';
import { itemsFromEvents, itemsFromSteps, type SessionEventRow } from '@/lib/activity';
import { findModel, modelDisplayName, type AiState, type ProviderRow } from '@/lib/models';

const VIEW_LABEL: Record<AppView, string> = {
  chat: '对话',
  market: '技能市场',
  settings: '设置',
};

function getUid(): string {
  try {
    return localStorage.getItem('wda_uid') || '';
  } catch {
    return '';
  }
}

export default function App() {
  const { items, link, sendText, runtime, sessionId, loadSession, newSession, setSpace, deleteMessage } = useAgent();
  const [view, setView] = useState<AppView>('chat');
  const [expanded, setExpanded] = useState(true);
  const [activityOpen, setActivityOpen] = useState(false);
  const [historyEvents, setHistoryEvents] = useState<SessionEventRow[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [projects, setProjects] = useState<{ slug: string; title: string }[]>([]);
  const [activeProject, setActiveProject] = useState('default');
  const [toast, setToast] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [ai, setAi] = useState<AiState | null>(null);
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [permMode, setPermMode] = useState<'strict' | 'smart' | 'full'>('smart');
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [schedulesLoading, setSchedulesLoading] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSectionId>('profile');
  const [settingsProvider, setSettingsProvider] = useState('');
  const [prefill, setPrefill] = useState<{ text: string; seq: number } | undefined>(undefined);
  const toastTimer = useRef<number | undefined>(undefined);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const notice = (text: string) => {
    setToast(text);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2600);
  };

  const loadSettings = useCallback(async () => {
    try {
      const r = await fetch('/api/settings');
      const d = await r.json();
      if (!d?.ok) return;
      setAi(d.ai as AiState);
      setProviders((d.providers || []) as ProviderRow[]);
      const mode = d?.security?.mode;
      if (mode === 'strict' || mode === 'smart' || mode === 'full') setPermMode(mode);
    } catch {
      /* 读不到就沿用现状 */
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const loadSchedules = useCallback(async () => {
    setSchedulesLoading(true);
    try {
      const r = await fetch(`/api/schedules?uid=${encodeURIComponent(getUid())}`);
      const d = await r.json();
      if (d?.ok) {
        setSchedules(
          (d.items || []).map((x: Record<string, unknown>) => ({
            id: Number(x.id || 0),
            title: String(x.title || x.text || '定时任务'),
            when: String(x.when || ''),
            enabled: x.enabled !== false,
            runs: Number(x.runs || 0),
            next_run: String(x.next_run || ''),
          })),
        );
      }
    } catch {
      /* 读不到就当没有 */
    } finally {
      setSchedulesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (expanded) void loadSchedules();
  }, [expanded, loadSchedules]);

  // 历史会话的执行记录在事件流里；面板开着才拉，避免每次切换都读盘。
  const loadEvents = useCallback(async () => {
    if (!sessionId) {
      setHistoryEvents([]);
      return;
    }
    setEventsLoading(true);
    try {
      const r = await fetch(
        `/api/sessions/events?uid=${encodeURIComponent(getUid())}&session_id=${encodeURIComponent(sessionId)}&limit=600`,
      );
      const d = await r.json().catch(() => ({}));
      setHistoryEvents(d?.ok ? ((d.events || []) as SessionEventRow[]) : []);
    } catch {
      setHistoryEvents([]);
    } finally {
      setEventsLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    if (!activityOpen) return;
    void loadEvents();
  }, [activityOpen, loadEvents, items.length]);

  const switchModel = useCallback(
    async (providerId: string, modelId: string) => {
      try {
        const r = await fetch('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ai: { provider: providerId, model: modelId } }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || d.ok === false) {
          notice(String(d.detail || d.error || '切换模型失败'));
          return false;
        }
        setAi(d.ai as AiState);
        setProviders((d.providers || []) as ProviderRow[]);
        const m = findModel((d.providers || []) as ProviderRow[], providerId, modelId);
        notice(`已切换到 ${m ? modelDisplayName(m) : modelId}，下一条消息生效。`);
        return true;
      } catch {
        notice('切换请求没发出去，检查本机服务。');
        return false;
      }
    },
    [notice],
  );

  const openModelSettings = useCallback((providerId?: string) => {
    setSettingsSection('model');
    setSettingsProvider(providerId || '');
    setView('settings');
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'k') {
        e.preventDefault();
        setExpanded(true);
        setView('chat');
        window.setTimeout(() => searchRef.current?.focus(), 60);
      } else if (k === 'n') {
        e.preventDefault();
        void handleNewSession();
      } else if (k === 'b') {
        e.preventDefault();
        setExpanded((v) => !v);
      } else if (k === ',') {
        e.preventDefault();
        setView('settings');
      } else if (k === '1') {
        e.preventDefault();
        setView('chat');
      } else if (k === '2') {
        e.preventDefault();
        window.location.href = '/';
      } else if (k === '3') {
        e.preventDefault();
        setView('market');
      } else if (k === 'a' && e.shiftKey) {
        e.preventDefault();
        setActivityOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const loadSessions = useCallback(async () => {
    try {
      let uid = '';
      try {
        uid = localStorage.getItem('wda_uid') || '';
      } catch {
        uid = '';
      }
      const [r, sr] = await Promise.all([
        fetch(`/api/sessions?uid=${encodeURIComponent(uid)}`),
        fetch('/api/state'),
      ]);
      const d = await r.json();
      if (d.ok) {
        setSessions(
          (d.items || []).map((x: Record<string, unknown>) => ({
            id: String(x.id || ''),
            title: String(x.title || '新会话'),
            count: Number(x.count || 0),
            updated_at: Number(x.updated_at || 0),
            space_id: String(x.space_id || 'default'),
            pinned: !!x.pinned,
            favorite: !!x.favorite,
          })),
        );
      }
      try {
        const st = await sr.json();
        const items = (st?.spaces?.items || []) as { slug?: string; title?: string }[];
        if (items.length) {
          setProjects(items.map((p) => ({ slug: String(p.slug || 'default'), title: String(p.title || p.slug || '项目') })));
        }
      } catch {
        /* 项目列表读不到时保留现状 */
      }
    } catch {
      /* 列表读不到时保留现状 */
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [expanded, loadSessions]);

  useEffect(() => {
    setSpace(activeProject);
  }, [activeProject, setSpace]);

  const visibleSessions = sessions.filter((s) => (s.space_id || 'default') === activeProject);

  const handleNewSession = async () => {
    await newSession(activeProject);
    void loadSessions();
    setView('chat');
    notice('已新建会话，上下文是干净的。');
  };

  const handleSelectSession = async (id: string) => {
    if (id === sessionId) return;
    await loadSession(id);
    const target = sessions.find((s) => s.id === id);
    if (target?.space_id && target.space_id !== activeProject) setActiveProject(target.space_id);
    setView('chat');
    notice('已切换会话，历史已载入。');
  };

  const handleCreateProject = async (title: string) => {
    try {
      const r = await fetch('/api/spaces/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: getUid(), title }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) {
        notice(String(d.detail || '建项目失败'));
        return;
      }
      const slug = String(d?.space?.slug || '');
      await loadSessions();
      if (slug) setActiveProject(slug);
      notice(`项目「${title}」已创建。`);
    } catch {
      notice('建项目请求没发出去。');
    }
  };

  const patchSession = async (body: Record<string, unknown>, okText: string) => {
    try {
      const r = await fetch('/api/sessions/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: getUid(), ...body }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) {
        notice(String(d.detail || '操作失败'));
        return;
      }
      await loadSessions();
      if (okText) notice(okText);
    } catch {
      notice('请求没发出去。');
    }
  };

  const handleRenameSession = (id: string, title: string) => void patchSession({ session_id: id, title }, '已改名。');
  const handleTogglePin = (id: string, pinned: boolean) =>
    void patchSession({ session_id: id, pinned }, pinned ? '已置顶。' : '已取消置顶。');
  const handleToggleFavorite = (id: string, favorite: boolean) =>
    void patchSession({ session_id: id, favorite }, favorite ? '已收藏。' : '已取消收藏。');

  const handleCopySession = async (id: string) => {
    try {
      const r = await fetch('/api/sessions/copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: getUid(), session_id: id }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) {
        notice(String(d.detail || '复制失败'));
        return;
      }
      await loadSessions();
      notice('已复制成新会话（副本）。');
    } catch {
      notice('复制请求没发出去。');
    }
  };

  const handleDeleteSession = async (id: string) => {
    try {
      const r = await fetch('/api/sessions/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: getUid(), session_id: id }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) {
        notice(String(d.detail || '删除失败'));
        return;
      }
      if (id === sessionId) await loadSession('');
      await loadSessions();
      notice('会话已删除。');
    } catch {
      notice('删除请求没发出去。');
    }
  };

  const handleDeleteSessions = async (ids: string[]) => {
    if (!ids.length) return;
    try {
      const r = await fetch('/api/sessions/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: getUid(), session_ids: ids }),
      });
      const d = await r.json().catch(() => ({}));
      const deleted: string[] = Array.isArray(d.deleted) ? d.deleted.map(String) : [];
      const failed: unknown[] = Array.isArray(d.failed) ? d.failed : [];
      if (!r.ok && !deleted.length) {
        notice(String(d.detail || '批量删除失败'));
        return;
      }
      if (sessionId && deleted.includes(sessionId)) await loadSession('');
      await loadSessions();
      if (deleted.length) {
        notice(failed.length
          ? `已删除 ${deleted.length} 个，${failed.length} 个没删掉。`
          : `已删除 ${deleted.length} 个会话。`);
      } else {
        notice(String(d.detail || '没有会话被删除。'));
      }
    } catch {
      notice('批量删除请求没发出去。');
    }
  };

  const handleRenameProject = async (slug: string, title: string) => {
    try {
      const r = await fetch('/api/spaces/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, title }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) {
        notice(String(d.detail || '改名失败'));
        return;
      }
      await loadSessions();
      notice('项目已改名。');
    } catch {
      notice('改名请求没发出去。');
    }
  };

  const handleNewSessionInProject = async (slug: string) => {
    setActiveProject(slug);
    await newSession(slug);
    await loadSessions();
    setView('chat');
    notice('已在该项目里新建会话。');
  };

  const handleDeleteSchedules = async (ids: number[]) => {
    if (!ids.length) return;
    try {
      const r = await fetch(`/api/schedules/delete?uid=${encodeURIComponent(getUid())}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      const d = await r.json().catch(() => ({}));
      const deleted: number[] = Array.isArray(d.deleted) ? d.deleted.map(Number) : [];
      const failed: unknown[] = Array.isArray(d.failed) ? d.failed : [];
      if (!r.ok && !deleted.length) {
        notice(String(d.detail || '批量删除定时任务失败'));
        return;
      }
      await loadSchedules();
      if (deleted.length) {
        notice(failed.length
          ? `已删除 ${deleted.length} 个定时任务，${failed.length} 个没删掉。`
          : `已删除 ${deleted.length} 个定时任务。`);
      } else {
        notice(String(d.detail || '没有定时任务被删除。'));
      }
    } catch {
      notice('批量删除定时任务请求没发出去。');
    }
  };

  const handleToggleSchedule = async (id: number) => {
    try {
      const r = await fetch(`/api/schedules/toggle?uid=${encodeURIComponent(getUid())}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.ok === false) {
        notice(String(d.detail || '切换定时任务失败'));
        return;
      }
      void loadSchedules();
    } catch {
      notice('切换请求没发出去。');
    }
  };

  const handleNewSchedule = () => {
    setView('chat');
    setPrefill({ text: '新建定时任务：每天 9 点帮我', seq: Date.now() });
    notice('把要做的事和频率说清楚，回车它会帮你建好。');
  };

  const headerLink =
    'inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[12px] text-ink-3 transition-colors hover:bg-hover hover:text-ink-2';
  const menuItem =
    'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-ink-2 hover:bg-hover active:scale-[0.99]';

  const lastTurn = [...items].reverse().find((i) => i.kind === 'assistant')?.turn ?? null;
  const liveItems = lastTurn ? itemsFromSteps(lastTurn.steps, lastTurn.meta) : [];
  const activityItems = liveItems.length ? liveItems : itemsFromEvents(historyEvents);

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <div className="flex h-full">
        <Sidebar
          link={link}
          view={view}
          expanded={expanded}
          onToggle={() => setExpanded((v) => !v)}
          sessions={visibleSessions}
          activeSessionId={sessionId}
          projects={projects}
          activeProject={activeProject}
          onSelectProject={setActiveProject}
          onCreateProject={(t) => void handleCreateProject(t)}
          onNewSession={() => void handleNewSession()}
          onSelectSession={(id) => void handleSelectSession(id)}
          onNavigate={setView}
          onNotice={notice}
          schedules={schedules}
          schedulesLoading={schedulesLoading}
          onToggleSchedule={(id) => void handleToggleSchedule(id)}
          onDeleteSchedules={(ids) => void handleDeleteSchedules(ids)}
          onNewSchedule={handleNewSchedule}
          onRenameSession={handleRenameSession}
          onDeleteSession={(id) => void handleDeleteSession(id)}
          onDeleteSessions={(ids) => void handleDeleteSessions(ids)}
          onTogglePin={handleTogglePin}
          onToggleFavorite={handleToggleFavorite}
          onCopySession={(id) => void handleCopySession(id)}
          onRenameProject={(slug, title) => void handleRenameProject(slug, title)}
          onNewSessionInProject={(slug) => void handleNewSessionInProject(slug)}
          searchInputRef={searchRef}
        />

        <main className="flex min-w-0 flex-1 flex-col bg-paper">
          <header className="relative flex h-12 shrink-0 items-center gap-2 border-b border-line/70 bg-panel px-3.5">
            <div className="flex h-6 w-6 items-center justify-center rounded-[6px] bg-accent text-[11.5px] font-semibold text-white">
              A
            </div>
            <span className="text-[13px] font-semibold tracking-tight text-ink">Agent Team</span>
            <button
              type="button"
              onClick={() => {
                window.location.href = '/';
              }}
              title="切换到 Agent 模式"
              className="rounded-full border border-line px-1.5 py-px text-[9.5px] text-ink-3 transition-colors hover:border-line-strong hover:text-ink-2"
            >
              基础聊天
            </button>
            <span className="mx-0.5 text-[12.5px] text-ink-3">/</span>
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[13px] text-ink-2 transition-colors hover:bg-hover hover:text-ink"
              >
                {VIEW_LABEL[view]}
                <ChevronDown className="h-3.5 w-3.5 text-ink-3" />
              </button>
              {menuOpen ? (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                  <div className="absolute left-0 top-full z-50 mt-1.5 w-[190px] rounded-xl border border-line bg-panel py-1 shadow-lg">
                    <button type="button" className={menuItem} onClick={() => { setView('chat'); setMenuOpen(false); }}>
                      <MessagesMenuIcon /> 对话
                      <span className={`ml-auto h-1.5 w-1.5 rounded-full ${link === 'online' ? 'bg-ok' : link === 'connecting' ? 'bg-warn' : 'bg-danger'}`} />
                    </button>
                    <button
                      type="button"
                      className={menuItem}
                      onClick={() => {
                        window.location.href = '/';
                        setMenuOpen(false);
                      }}
                    >
                      <Users className="h-3.5 w-3.5" /> 多员工模式
                    </button>
                    <button type="button" className={menuItem} onClick={() => { setView('market'); setMenuOpen(false); }}>
                      <Store className="h-3.5 w-3.5" /> 技能市场
                    </button>
                    <button type="button" className={menuItem} onClick={() => { setView('settings'); setMenuOpen(false); }}>
                      <SettingsIcon className="h-3.5 w-3.5" /> 设置
                    </button>
                    <div className="my-1 h-px bg-line/70" />
                    <button
                      type="button"
                      className={menuItem}
                      onClick={() => { setMenuOpen(false); notice('Agent Team v0.7.3 · 多智能体数字员工工作台'); }}
                    >
                      <Info className="h-3.5 w-3.5" /> 关于
                    </button>
                  </div>
                </>
              ) : null}
            </div>

            <div className="flex-1" />
            <button
              type="button"
              className={headerLink}
              title="执行详情（Ctrl+Shift+A）"
              onClick={() => setActivityOpen((v) => !v)}
            >
              <ListTree className="h-4 w-4" />
              <span className="hidden sm:inline">执行详情</span>
            </button>
            <button
              type="button"
              className={headerLink}
              title="使用手册（HTML / Word）"
              onClick={async () => {
                try {
                  const r = await fetch('/api/appsettings/link/open', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url: `${window.location.origin}/docs` }),
                  });
                  const d = await r.json().catch(() => ({}));
                  if (!r.ok || d.ok === false) {
                    notice(`没能在浏览器打开。手册在 文档/使用手册.html 与 文档/使用手册.docx。${d.detail ? `（${d.detail}）` : ''}`);
                  }
                } catch {
                  notice('手册在 文档/使用手册.html 与 文档/使用手册.docx。');
                }
              }}
            >
              文档
            </button>
            <a
              href="https://github.com/bo117/AgentTeam"
              target="_blank"
              rel="noreferrer"
              className={headerLink}
              title="GitHub 仓库"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
                <path d="M12 2C6.48 2 2 6.58 2 12.25c0 4.53 2.87 8.37 6.84 9.73.5.1.68-.22.68-.49v-1.7c-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.5-1.11-1.5-.91-.63.07-.62.07-.62 1 .07 1.53 1.06 1.53 1.06.9 1.57 2.36 1.12 2.94.86.09-.66.35-1.12.63-1.38-2.22-.26-4.56-1.14-4.56-5.07 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.7 0 0 .84-.28 2.75 1.05a9.36 9.36 0 0 1 5 0c1.91-1.33 2.75-1.05 2.75-1.05.55 1.4.2 2.44.1 2.7.64.72 1.03 1.63 1.03 2.75 0 3.94-2.34 4.8-4.57 5.06.36.31.68.93.68 1.88v2.78c0 .27.18.6.69.49A10.02 10.02 0 0 0 22 12.25C22 6.58 17.52 2 12 2Z" />
              </svg>
            </a>
            <button
              type="button"
              className={headerLink}
              title="主题与强调色"
              onClick={() => {
                setSettingsSection('appearance');
                setView('settings');
              }}
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" strokeLinecap="round" />
              </svg>
            </button>
          </header>

          {link === 'offline' && view === 'chat' ? (
            <div className="border-b border-danger-line bg-danger-soft px-5 py-1.5 text-center text-[12px] text-danger">
              连不上本机服务（127.0.0.1:8848 可能没启动），正在自动重试。
            </div>
          ) : null}

          {view === 'settings' ? (
            <div className="min-h-0 flex-1">
              <SettingsView
                section={settingsSection}
                onSectionChange={setSettingsSection}
                focusProvider={settingsProvider}
                onImported={() => void loadSessions()}
                onSaved={() => void loadSettings()}
              />
            </div>
          ) : view === 'market' ? (
            <div className="min-h-0 flex-1">
              <MarketView onNotice={notice} />
            </div>
          ) : (
            <div className="min-h-0 flex-1">
              <ClaudeThread
                onNotice={notice}
                onSend={sendText}
                ai={ai}
                providers={providers}
                onSwitchModel={switchModel}
                onManageModels={openModelSettings}
                permMode={permMode}
                onOpenSettings={() => {
                  setSettingsSection('security');
                  setView('settings');
                }}
                prefill={prefill}
                sessionId={sessionId}
                projectTitle={
                  projects.find((p) => p.slug === activeProject)?.title || activeProject
                }
                onNewChat={() => void handleNewSession()}
                onDeleteMessage={deleteMessage}
              />
            </div>
          )}
        </main>

        {activityOpen && view === 'chat' ? (
          <ActivityPanel
            items={activityItems}
            files={lastTurn?.files ?? []}
            texts={lastTurn ? [lastTurn.replyText] : []}
            loading={eventsLoading && !liveItems.length}
            onClose={() => setActivityOpen(false)}
            onNotice={notice}
          />
        ) : null}
      </div>

      {toast ? (
        <div className="pointer-events-none fixed bottom-28 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-[12px] text-paper shadow-lg">
          {toast}
        </div>
      ) : null}
    </AssistantRuntimeProvider>
  );
}

function MessagesMenuIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <rect x="3" y="4" width="18" height="13" rx="3" />
      <path d="M8 20l3-3" strokeLinecap="round" />
    </svg>
  );
}
