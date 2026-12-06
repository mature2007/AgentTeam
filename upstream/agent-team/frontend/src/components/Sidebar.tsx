import { useEffect, useMemo, useRef, useState } from 'react';
import {
  PanelLeft, Plus, Settings, Search, FolderKanban, Clock,
  Store, Users, MessageSquare, FolderPlus, Loader2,
  Pin, Star, Pencil, Copy, Trash2, FolderInput, MoreHorizontal, SquarePen,
  Check, ListChecks,
} from 'lucide-react';
import type { LinkState } from '@/lib/agent-socket';
import { cn } from '@/lib/utils';

export type AppView = 'chat' | 'settings' | 'market';

export interface SessionItem {
  id: string;
  title: string;
  count: number;
  updated_at: number;
  space_id?: string;
  pinned?: boolean;
  favorite?: boolean;
}

export interface ProjectItem {
  slug: string;
  title: string;
}

export interface ScheduleItem {
  id: number;
  title: string;
  when: string;
  enabled: boolean;
  runs: number;
  next_run?: string;
}

type MenuState =
  | { kind: 'session'; id: string; title: string; pinned: boolean; favorite: boolean; x: number; y: number }
  | { kind: 'project'; slug: string; title: string; x: number; y: number };

interface SidebarProps {
  link: LinkState;
  view: AppView;
  expanded: boolean;
  onToggle: () => void;
  sessions: SessionItem[];
  activeSessionId: string;
  projects: ProjectItem[];
  activeProject: string;
  onSelectProject: (slug: string) => void;
  onCreateProject: (title: string) => void;
  onNewSession: () => void;
  onSelectSession: (id: string) => void;
  onNavigate: (v: AppView) => void;
  onNotice: (text: string) => void;
  schedules: ScheduleItem[];
  schedulesLoading?: boolean;
  onToggleSchedule: (id: number) => void;
  onDeleteSchedules: (ids: number[]) => void;
  onNewSchedule: () => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  onRenameSession: (id: string, title: string) => void;
  onDeleteSession: (id: string) => void;
  onDeleteSessions: (ids: string[]) => void;
  onTogglePin: (id: string, pinned: boolean) => void;
  onToggleFavorite: (id: string, favorite: boolean) => void;
  onCopySession: (id: string) => void;
  onRenameProject: (slug: string, title: string) => void;
  onNewSessionInProject: (slug: string) => void;
}

function timeLabel(ts: number) {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

const Kbd = ({ children }: { children: string }) => (
  <span className="ml-auto shrink-0 rounded border border-line px-1 py-px font-mono text-[9.5px] text-ink-3">{children}</span>
);

function MenuRow({
  icon: Icon, label, kbd, danger, onClick,
}: {
  icon: typeof Pin;
  label: string;
  kbd?: string;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2 py-[5px] text-left text-[12.5px] transition-colors',
        danger ? 'text-danger hover:bg-danger-soft' : 'text-ink-2 hover:bg-hover',
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" />
      {label}
      {kbd ? <Kbd>{kbd}</Kbd> : null}
    </button>
  );
}

export function Sidebar({
  link,
  view,
  expanded,
  onToggle,
  sessions,
  activeSessionId,
  projects,
  activeProject,
  onSelectProject,
  onCreateProject,
  onNewSession,
  onSelectSession,
  onNavigate,
  onNotice,
  schedules,
  schedulesLoading,
  onToggleSchedule,
  onDeleteSchedules,
  onNewSchedule,
  searchInputRef,
  onRenameSession,
  onDeleteSession,
  onDeleteSessions,
  onTogglePin,
  onToggleFavorite,
  onCopySession,
  onRenameProject,
  onNewSessionInProject,
}: SidebarProps) {
  const [filter, setFilter] = useState('');
  const [creating, setCreating] = useState(false);
  const createRef = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [rename, setRename] = useState<{ kind: 'session' | 'project'; id: string; value: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState<{ id: string; title: string } | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmBatch, setConfirmBatch] = useState(false);
  const dragRef = useRef<{ active: boolean; startId: string; moved: boolean }>({
    active: false, startId: '', moved: false,
  });
  const [schedSelectMode, setSchedSelectMode] = useState(false);
  const [schedSelected, setSchedSelected] = useState<Set<number>>(new Set());
  const [confirmSchedBatch, setConfirmSchedBatch] = useState(false);
  const schedDragRef = useRef<{ active: boolean; startId: number; moved: boolean }>({
    active: false, startId: 0, moved: false,
  });
  const renameRef = useRef<HTMLInputElement>(null);

  const searching = filter.trim().length > 0;
  const shown = useMemo(() => {
    const list = sessions.filter((s) => !searching || s.title.toLowerCase().includes(filter.trim().toLowerCase()));
    // 置顶排前面；同一组内保持服务端顺序（sort 是稳定排序）。
    const sorted = [...list].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));
    return sorted.slice(0, 50);
  }, [sessions, filter, searching]);
  const toggleSel = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const selectAllShown = () => setSelected(new Set(shown.map((s) => s.id)));
  const exitSelect = () => {
    setSelectMode(false);
    setSelected(new Set());
    setConfirmBatch(false);
  };
  const toggleSchedSel = (id: number) => {
    setSchedSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const selectAllSchedules = () => setSchedSelected(new Set(schedules.map((s) => s.id)));
  const exitSchedSelect = () => {
    setSchedSelectMode(false);
    setSchedSelected(new Set());
    setConfirmSchedBatch(false);
  };

  const activeTitle = projects.find((p) => p.slug === activeProject)?.title || '默认项目';
  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of sessions) map[s.space_id || 'default'] = (map[s.space_id || 'default'] || 0) + 1;
    return map;
  }, [sessions]);

  useEffect(() => {
    if (!rename) return;
    const t = window.setTimeout(() => renameRef.current?.focus(), 30);
    return () => window.clearTimeout(t);
  }, [rename]);

  // 换项目 / 改搜索词时退出选择模式，避免删到列表外看不见的会话。
  useEffect(() => {
    setSelectMode(false);
    setSelected(new Set());
    setConfirmBatch(false);
    setSchedSelectMode(false);
    setSchedSelected(new Set());
    setConfirmSchedBatch(false);
  }, [activeProject, filter]);

  // 会话列表刷新后，把已经不存在的 id 从选中集合里摘掉。
  useEffect(() => {
    setSelected((prev) => {
      if (!prev.size) return prev;
      const live = new Set(sessions.map((s) => s.id));
      const next = new Set([...prev].filter((id) => live.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [sessions]);

  // 定时任务刷新后，把已经不存在的 id 从选中集合里摘掉。
  useEffect(() => {
    setSchedSelected((prev) => {
      if (!prev.size) return prev;
      const live = new Set(schedules.map((s) => s.id));
      const next = new Set([...prev].filter((id) => live.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [schedules]);

  // 拖选：按下开始，划过的行加入选中；没拖动就算一次点击。
  useEffect(() => {
    const endDrag = () => {
      const d = dragRef.current;
      if (d.active) {
        dragRef.current = { active: false, startId: '', moved: false };
        if (!d.moved && d.startId) toggleSel(d.startId);
      }
      const sd = schedDragRef.current;
      if (sd.active) {
        schedDragRef.current = { active: false, startId: 0, moved: false };
        if (!sd.moved && sd.startId) toggleSchedSel(sd.startId);
      }
    };
    window.addEventListener('mouseup', endDrag);
    return () => window.removeEventListener('mouseup', endDrag);
  }, []);

  // 右键菜单 / 重命名 / 删除确认的键盘操作（输入框里不劫持按键）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(null);
        setRename(null);
        setConfirmDel(null);
        if (confirmBatch) {
          setConfirmBatch(false);
        } else if (confirmSchedBatch) {
          setConfirmSchedBatch(false);
        } else if (selectMode) {
          setSelectMode(false);
          setSelected(new Set());
        } else if (schedSelectMode) {
          setSchedSelectMode(false);
          setSchedSelected(new Set());
        }
        return;
      }
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (typing || rename || confirmDel || confirmBatch || confirmSchedBatch) return;
      if (selectMode) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
          e.preventDefault();
          selectAllShown();
        } else if (e.key === 'Delete' && selected.size) {
          e.preventDefault();
          setConfirmBatch(true);
        }
        return;
      }
      if (schedSelectMode) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
          e.preventDefault();
          selectAllSchedules();
        } else if (e.key === 'Delete' && schedSelected.size) {
          e.preventDefault();
          setConfirmSchedBatch(true);
        }
        return;
      }
      const active = sessions.find((s) => s.id === activeSessionId);
      if (!active) return;
      if (e.key === 'F2') {
        e.preventDefault();
        setRename({ kind: 'session', id: active.id, value: active.title });
      } else if (e.key === 'Delete') {
        e.preventDefault();
        setConfirmDel({ id: active.id, title: active.title });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    activeSessionId, sessions, rename, confirmDel,
    selectMode, selected, confirmBatch, shown,
    schedSelectMode, schedSelected, confirmSchedBatch, schedules,
  ]);

  const dot = (
    <span
      className={cn(
        'h-2 w-2 rounded-full',
        link === 'online' ? 'bg-ok' : link === 'connecting' ? 'bg-warn' : 'bg-danger',
      )}
    />
  );

  const submitCreate = () => {
    const name = createRef.current?.value.trim() || '';
    if (!name) return;
    onCreateProject(name);
    setCreating(false);
  };

  const openSessionMenu = (s: SessionItem, x: number, y: number) => {
    setMenu({
      kind: 'session', id: s.id, title: s.title,
      pinned: !!s.pinned, favorite: !!s.favorite,
      x: Math.min(x, window.innerWidth - 220), y: Math.min(y, window.innerHeight - 280),
    });
  };
  const openProjectMenu = (p: ProjectItem, x: number, y: number) => {
    setMenu({
      kind: 'project', slug: p.slug, title: p.title,
      x: Math.min(x, window.innerWidth - 220), y: Math.min(y, window.innerHeight - 150),
    });
  };

  const navRow = (v: AppView, label: string, Icon: typeof Store, kbd: string) => (
    <button
      type="button"
      onClick={() => onNavigate(v)}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[12.5px] transition-colors active:scale-[0.99]',
        view === v ? 'bg-active text-ink' : 'text-ink-2 hover:bg-hover',
      )}
    >
      <Icon className="h-3.5 w-3.5 text-ink-3" />
      {label}
      <Kbd>{kbd}</Kbd>
    </button>
  );

  const overlays = (
    <>
      {menu ? (
        <>
          <div className="fixed inset-0 z-[60]" onClick={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null); }} />
          <div
            className="fixed z-[61] w-[208px] rounded-xl border border-line bg-panel p-1 shadow-xl"
            style={{ left: menu.x, top: menu.y }}
          >
            {menu.kind === 'session' ? (
              <>
                <MenuRow icon={MessageSquare} label="打开" onClick={() => { onSelectSession(menu.id); setMenu(null); }} />
                <MenuRow
                  icon={ListChecks}
                  label="全选当前列表"
                  onClick={() => { setMenu(null); exitSchedSelect(); setSelectMode(true); selectAllShown(); }}
                />
                <MenuRow
                  icon={Pencil}
                  label="重命名…"
                  kbd="F2"
                  onClick={() => { setRename({ kind: 'session', id: menu.id, value: menu.title }); setMenu(null); }}
                />
                <MenuRow
                  icon={Pin}
                  label={menu.pinned ? '取消置顶' : '置顶'}
                  onClick={() => { onTogglePin(menu.id, !menu.pinned); setMenu(null); }}
                />
                <MenuRow
                  icon={Star}
                  label={menu.favorite ? '取消收藏' : '收藏'}
                  onClick={() => { onToggleFavorite(menu.id, !menu.favorite); setMenu(null); }}
                />
                <MenuRow icon={Copy} label="复制会话" onClick={() => { onCopySession(menu.id); setMenu(null); }} />
                <div className="my-1 h-px bg-line/70" />
                <MenuRow
                  icon={Trash2}
                  label="删除…"
                  kbd="Del"
                  danger
                  onClick={() => { setConfirmDel({ id: menu.id, title: menu.title }); setMenu(null); }}
                />
              </>
            ) : (
              <>
                <MenuRow
                  icon={SquarePen}
                  label="在此项目新建会话"
                  onClick={() => { onNewSessionInProject(menu.slug); setMenu(null); }}
                />
                <MenuRow
                  icon={FolderInput}
                  label="打开此项目"
                  onClick={() => { onSelectProject(menu.slug); setMenu(null); }}
                />
                <MenuRow
                  icon={Pencil}
                  label="重命名项目…"
                  onClick={() => { setRename({ kind: 'project', id: menu.slug, value: menu.title }); setMenu(null); }}
                />
              </>
            )}
          </div>
        </>
      ) : null}

      {rename ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/25 p-6" onClick={() => setRename(null)}>
          <div
            className="w-full max-w-[360px] rounded-xl border border-line bg-paper p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-[14px] font-medium text-ink">
              {rename.kind === 'session' ? '重命名会话' : '重命名项目'}
            </div>
            <input
              ref={renameRef}
              value={rename.value}
              onChange={(e) => setRename({ ...rename, value: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  const v = rename.value.trim();
                  if (!v) return;
                  if (rename.kind === 'session') onRenameSession(rename.id, v);
                  else onRenameProject(rename.id, v);
                  setRename(null);
                }
                if (e.key === 'Escape') setRename(null);
              }}
              className="mt-2.5 w-full rounded-lg border border-line bg-panel px-3 py-2 text-[13px] focus:border-accent focus:outline-none"
            />
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRename(null)}
                className="rounded-lg border border-line bg-panel px-3 py-1.5 text-[12.5px] text-ink-2 hover:bg-hover"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  const v = rename.value.trim();
                  if (!v) return;
                  if (rename.kind === 'session') onRenameSession(rename.id, v);
                  else onRenameProject(rename.id, v);
                  setRename(null);
                }}
                className="rounded-lg bg-accent px-3 py-1.5 text-[12.5px] font-medium text-white hover:bg-accent-strong"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {confirmDel ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/25 p-6" onClick={() => setConfirmDel(null)}>
          <div
            className="w-full max-w-[380px] rounded-xl border border-line bg-paper p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-[14px] font-medium text-ink">删除「{confirmDel.title}」？</div>
            <div className="mt-1.5 text-[12px] leading-5 text-ink-3">
              聊天记录、执行记录和事件流都会一并清掉，
              <span className="font-medium text-danger">不可恢复</span>。
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDel(null)}
                className="rounded-lg border border-line bg-panel px-3 py-1.5 text-[12.5px] text-ink-2 hover:bg-hover"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => { onDeleteSession(confirmDel.id); setConfirmDel(null); }}
                className="rounded-lg bg-danger px-3 py-1.5 text-[12.5px] font-medium text-white hover:opacity-90"
              >
                删除
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {confirmBatch ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/25 p-6" onClick={() => setConfirmBatch(false)}>
          <div
            className="w-full max-w-[380px] rounded-xl border border-line bg-paper p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-[14px] font-medium text-ink">删除选中的 {selected.size} 个会话？</div>
            <div className="mt-1.5 text-[12px] leading-5 text-ink-3">
              聊天记录、执行记录和事件流都会一并清掉，
              <span className="font-medium text-danger">不可恢复</span>。
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmBatch(false)}
                className="rounded-lg border border-line bg-panel px-3 py-1.5 text-[12.5px] text-ink-2 hover:bg-hover"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  const ids = [...selected];
                  setConfirmBatch(false);
                  exitSelect();
                  onDeleteSessions(ids);
                }}
                className="rounded-lg bg-danger px-3 py-1.5 text-[12.5px] font-medium text-white hover:opacity-90"
              >
                删除
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {confirmSchedBatch ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/25 p-6" onClick={() => setConfirmSchedBatch(false)}>
          <div
            className="w-full max-w-[380px] rounded-xl border border-line bg-paper p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-[14px] font-medium text-ink">删除选中的 {schedSelected.size} 个定时任务？</div>
            <div className="mt-1.5 text-[12px] leading-5 text-ink-3">
              到点将不再执行，任务会从列表里移除，
              <span className="font-medium text-danger">不可恢复</span>。
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmSchedBatch(false)}
                className="rounded-lg border border-line bg-panel px-3 py-1.5 text-[12.5px] text-ink-2 hover:bg-hover"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  const ids = [...schedSelected];
                  setConfirmSchedBatch(false);
                  exitSchedSelect();
                  onDeleteSchedules(ids);
                }}
                className="rounded-lg bg-danger px-3 py-1.5 text-[12.5px] font-medium text-white hover:opacity-90"
              >
                删除
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );

  if (!expanded) {
    return (
      <aside className="flex w-11 shrink-0 flex-col items-center border-r border-line bg-sidebar pb-3 pt-2">
        <button
          type="button"
          title="展开侧边栏（Ctrl+B）"
          onClick={onToggle}
          className="flex h-7 w-7 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-hover hover:text-ink-2 active:scale-95"
        >
          <PanelLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="新建对话（Ctrl+N）"
          onClick={onNewSession}
          className="mt-3 flex h-7 w-7 items-center justify-center rounded-full bg-panel text-ink-2 shadow-sm transition-colors hover:bg-hover active:scale-95"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="搜索会话（Ctrl+K）"
          onClick={() => {
            onToggle();
            window.setTimeout(() => searchInputRef?.current?.focus(), 60);
          }}
          className="mt-2 flex h-7 w-7 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-hover hover:text-ink-2 active:scale-95"
        >
          <Search className="h-4 w-4" />
        </button>
        <div className="flex-1" />
        <button
          type="button"
          title="多员工模式（Ctrl+2）"
          onClick={() => {
            window.location.href = '/';
          }}
          className="mb-1 flex h-8 w-8 items-center justify-center rounded-lg text-ink-3 transition-colors hover:bg-hover hover:text-ink-2"
        >
          <Users className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="技能市场（Ctrl+3）"
          onClick={() => onNavigate('market')}
          className={cn(
            'mb-1 flex h-8 w-8 items-center justify-center rounded-lg transition-colors',
            view === 'market' ? 'bg-active text-ink' : 'text-ink-3 hover:bg-hover hover:text-ink-2',
          )}
        >
          <Store className="h-4 w-4" />
        </button>
        <button
          type="button"
          title={link === 'online' ? '服务已连接' : link === 'connecting' ? '正在连接…' : '连接断开，重试中'}
          onClick={() =>
            onNotice(
              link === 'online' ? '本机服务连接正常。' : '连不上本机服务：127.0.0.1:8848 可能没启动，正在自动重试。',
            )
          }
          className="mb-2 flex h-8 w-8 items-center justify-center"
        >
          {dot}
        </button>
        <button
          type="button"
          title="设置（Ctrl+,）"
          onClick={() => onNavigate('settings')}
          className={cn(
            'flex h-9 w-9 items-center justify-center rounded-lg transition-colors active:scale-95',
            view === 'settings' ? 'bg-active text-ink' : 'text-ink-3 hover:bg-hover hover:text-ink-2',
          )}
        >
          <Settings className="h-[17px] w-[17px]" />
        </button>
      </aside>
    );
  }

  return (
    <aside className="flex w-[240px] shrink-0 flex-col border-r border-line bg-sidebar">
      {overlays}
      <div className="flex h-10 shrink-0 items-center px-1.5">
        <button
          type="button"
          title="收起侧边栏（Ctrl+B）"
          onClick={onToggle}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-3 transition-colors hover:bg-hover hover:text-ink-2 active:scale-95"
        >
          <PanelLeft className="h-4 w-4" />
        </button>
        <span className="ml-2 text-[12.5px] font-medium">对话</span>
        <div className="flex-1" />
        {dot}
      </div>

      <div className="px-2 pb-1.5">
        <div className="flex items-center gap-1.5 rounded-md border border-line bg-panel px-2 py-1">
          <Search className="h-3.5 w-3.5 text-ink-3" />
          <input
            ref={searchInputRef}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="搜索会话…"
            className="w-full min-w-0 bg-transparent text-[12px] focus:outline-none"
          />
          {searching ? null : <Kbd>Ctrl K</Kbd>}
        </div>
      </div>

      <div className="px-3 pb-2">
        <button
          type="button"
          onClick={onNewSession}
          className="flex w-full items-center gap-2 rounded-md border border-line bg-panel px-2 py-1.5 text-[12.5px] font-medium text-ink transition-colors hover:bg-hover active:scale-[0.99]"
        >
          <Plus className="h-4 w-4" /> 新建对话
          <Kbd>Ctrl N</Kbd>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-3">
        {searching ? null : (
          <>
            <div className="mt-1">
              <div className="flex items-center gap-1.5 px-2 pb-1 pt-3">
                <span className="text-[10.5px] font-medium tracking-wide text-ink-3">自动化</span>
                {!schedulesLoading && schedules.length ? (
                  <div className="ml-auto flex shrink-0 items-center gap-0.5">
                    {!schedSelectMode ? (
                      <button
                        type="button"
                        onClick={() => { exitSelect(); setSchedSelectMode(true); selectAllSchedules(); }}
                        title="全选定时任务并进入多选"
                        className="rounded px-1.5 py-px text-[10.5px] text-accent hover:bg-hover"
                      >
                        全选
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        if (schedSelectMode) exitSchedSelect();
                        else { exitSelect(); setSchedSelectMode(true); }
                      }}
                      title={schedSelectMode ? '退出多选' : '多选定时任务（可全选后批量删除）'}
                      className={cn(
                        'rounded px-1.5 py-px text-[10.5px] transition-colors',
                        schedSelectMode ? 'bg-active text-ink' : 'text-ink-3 hover:bg-hover hover:text-ink-2',
                      )}
                    >
                      {schedSelectMode ? '完成' : '选择'}
                    </button>
                  </div>
                ) : null}
              </div>

              {schedSelectMode ? (
                <>
                  <div className="mx-1 mb-1 flex flex-wrap items-center gap-1 rounded-md border border-line bg-panel px-1.5 py-1 text-[10.5px]">
                    <span className="text-ink-2">
                      已选 <b className="text-ink tabular-nums">{schedSelected.size}</b> 项
                    </span>
                    <button type="button" onClick={selectAllSchedules} className="rounded px-1 py-px text-accent hover:bg-hover">全选</button>
                    <button
                      type="button"
                      onClick={() => setSchedSelected(new Set())}
                      disabled={!schedSelected.size}
                      className="rounded px-1 py-px text-ink-3 hover:bg-hover hover:text-ink-2 disabled:opacity-40"
                    >
                      取消选择
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmSchedBatch(true)}
                      disabled={!schedSelected.size}
                      className="ml-auto rounded px-1 py-px font-medium text-danger hover:bg-danger-soft disabled:opacity-40"
                    >
                      删除所选
                    </button>
                  </div>
                  {!schedSelected.size ? (
                    <div className="px-2 pb-1 text-[10.5px] text-ink-3">点行选中，按住上下拖动可连续选。</div>
                  ) : null}
                </>
              ) : null}

              {schedulesLoading ? (
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] text-ink-3">
                  <Loader2 className="h-3 w-3 animate-spin" /> 读取中…
                </div>
              ) : schedules.length === 0 ? (
                <button
                  type="button"
                  onClick={onNewSchedule}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-ink-3 hover:bg-hover hover:text-ink-2"
                >
                  <Clock className="h-3.5 w-3.5" /> 还没有定时任务，点这里建
                </button>
              ) : (
                schedules.map((s) => (
                  <div
                    key={s.id}
                    role={schedSelectMode ? 'button' : undefined}
                    tabIndex={schedSelectMode ? 0 : undefined}
                    onMouseDown={(e) => {
                      if (!schedSelectMode) return;
                      e.preventDefault();
                      schedDragRef.current = { active: true, startId: s.id, moved: false };
                    }}
                    onMouseEnter={() => {
                      if (!schedSelectMode) return;
                      const d = schedDragRef.current;
                      if (!d.active) return;
                      d.moved = true;
                      setSchedSelected((prev) => {
                        let next = prev;
                        for (const id of [d.startId, s.id]) {
                          if (!next.has(id)) {
                            if (next === prev) next = new Set(prev);
                            next.add(id);
                          }
                        }
                        return next;
                      });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && schedSelectMode) toggleSchedSel(s.id);
                    }}
                    className={cn(
                      'group flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px]',
                      schedSelectMode
                        ? cn('cursor-pointer select-none', schedSelected.has(s.id) ? 'bg-accent-soft' : 'hover:bg-hover')
                        : 'text-ink-2 hover:bg-hover',
                    )}
                  >
                    {schedSelectMode ? (
                      <span
                        className={cn(
                          'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border transition-colors',
                          schedSelected.has(s.id)
                            ? 'border-accent bg-accent text-white'
                            : 'border-line-strong bg-panel',
                        )}
                      >
                        {schedSelected.has(s.id) ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
                      </span>
                    ) : (
                      <Clock className={cn('h-3.5 w-3.5 shrink-0', s.enabled ? 'text-accent' : 'text-ink-3')} />
                    )}
                    {schedSelectMode ? (
                      <span className="min-w-0 flex-1 truncate text-ink">{s.title}</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onNotice(`${s.title} · ${s.when}${s.next_run ? ` · 下次 ${s.next_run}` : ''}`)}
                        className="min-w-0 flex-1 truncate text-left"
                        title={`${s.title} · ${s.when}`}
                      >
                        {s.title}
                      </button>
                    )}
                    {!schedSelectMode ? (
                      <button
                        type="button"
                        onClick={() => onToggleSchedule(s.id)}
                        title={s.enabled ? '点一下暂停' : '点一下启用'}
                        className={cn(
                          'shrink-0 rounded px-1.5 py-px text-[10.5px] transition-colors',
                          s.enabled ? 'bg-ok-soft text-ok' : 'border border-line text-ink-3',
                        )}
                      >
                        {s.enabled ? '开' : '关'}
                      </button>
                    ) : null}
                  </div>
                ))
              )}
              {schedules.length > 0 && !schedSelectMode ? (
                <button
                  type="button"
                  onClick={onNewSchedule}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-ink-3 hover:bg-hover hover:text-ink-2"
                >
                  <Plus className="h-3 w-3" /> 新建定时任务
                </button>
              ) : null}
            </div>

            <div className="mt-3">
              <div className="px-2 pb-1 pt-3 text-[10.5px] font-medium tracking-wide text-ink-3">工作区</div>
              {projects.map((p) => (
                <div
                  key={p.slug}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectProject(p.slug)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onSelectProject(p.slug);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    openProjectMenu(p, e.clientX, e.clientY);
                  }}
                  title="右键：更多操作"
                  className={cn(
                    'group flex w-full cursor-default items-center gap-2 rounded-md px-2 py-1 text-left text-[12.5px] transition-colors',
                    p.slug === activeProject ? 'bg-active text-ink' : 'text-ink-2 hover:bg-hover',
                  )}
                >
                  <FolderKanban className="h-3.5 w-3.5 shrink-0 text-ink-3" />
                  <span className="min-w-0 flex-1 truncate">{p.title}</span>
                  <span className="shrink-0 text-[11px] tabular-nums text-ink-3 group-hover:hidden">{counts[p.slug] || 0}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      openProjectMenu(p, r.left - 180, r.bottom + 2);
                    }}
                    className="hidden h-5 w-5 shrink-0 items-center justify-center rounded text-ink-3 hover:bg-hover hover:text-ink-2 group-hover:flex"
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              {creating ? (
                <div className="px-2 py-1">
                  <input
                    ref={createRef}
                    autoFocus
                    placeholder="项目名，回车创建"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) submitCreate();
                      if (e.key === 'Escape') setCreating(false);
                    }}
                    className="w-full rounded-md border border-line bg-paper px-2 py-1 text-[12px] focus:border-accent focus:outline-none"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setCreating(true)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-ink-3 hover:bg-hover hover:text-ink-2"
                >
                  <FolderPlus className="h-3.5 w-3.5" /> 新建项目
                </button>
              )}
            </div>
          </>
        )}

        <div className="mt-3">
          <div className="flex items-center gap-1.5 px-2 pb-1 pt-3">
            <span className="min-w-0 truncate text-[10.5px] font-medium tracking-wide text-ink-3">
              {searching ? `搜索结果（${shown.length}）` : `最近任务 · ${activeTitle}`}
            </span>
            {shown.length ? (
              <div className="ml-auto flex shrink-0 items-center gap-0.5">
                {!selectMode ? (
                  <button
                    type="button"
                    onClick={() => { exitSchedSelect(); setSelectMode(true); selectAllShown(); }}
                    title="全选当前列表并进入多选"
                    className="rounded px-1.5 py-px text-[10.5px] text-accent hover:bg-hover"
                  >
                    全选
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    if (selectMode) exitSelect();
                    else { exitSchedSelect(); setSelectMode(true); }
                  }}
                  title={selectMode ? '退出多选' : '多选会话（可全选后批量删除）'}
                  className={cn(
                    'rounded px-1.5 py-px text-[10.5px] transition-colors',
                    selectMode ? 'bg-active text-ink' : 'text-ink-3 hover:bg-hover hover:text-ink-2',
                  )}
                >
                  {selectMode ? '完成' : '选择'}
                </button>
              </div>
            ) : null}
          </div>

          {selectMode ? (
            <>
              <div className="mx-1 mb-1 flex flex-wrap items-center gap-1 rounded-md border border-line bg-panel px-1.5 py-1 text-[10.5px]">
                <span className="text-ink-2">
                  已选 <b className="text-ink tabular-nums">{selected.size}</b> 项
                </span>
                <button
                  type="button"
                  onClick={selectAllShown}
                  className="rounded px-1 py-px text-accent hover:bg-hover"
                  title="全选当前列表里的会话"
                >
                  全选
                </button>
                <button
                  type="button"
                  onClick={() => setSelected(new Set())}
                  disabled={!selected.size}
                  className="rounded px-1 py-px text-ink-3 hover:bg-hover hover:text-ink-2 disabled:opacity-40"
                >
                  取消选择
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmBatch(true)}
                  disabled={!selected.size}
                  className="ml-auto rounded px-1 py-px font-medium text-danger hover:bg-danger-soft disabled:opacity-40"
                >
                  删除所选
                </button>
              </div>
              {!selected.size ? (
                <div className="px-2 pb-1 text-[10.5px] text-ink-3">点行选中，按住上下拖动可连续选。</div>
              ) : null}
            </>
          ) : null}

          {shown.length === 0 ? (
            <div className="px-2.5 py-4 text-center text-[12px] leading-5 text-ink-3">
              {sessions.length === 0 ? '这个项目还没有会话。' : '没有匹配的会话。'}
            </div>
          ) : (
            shown.map((s) => (
              <div
                key={s.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (selectMode) return;
                  onSelectSession(s.id);
                }}
                onMouseDown={(e) => {
                  if (!selectMode) return;
                  e.preventDefault();
                  dragRef.current = { active: true, startId: s.id, moved: false };
                }}
                onMouseEnter={() => {
                  if (!selectMode) return;
                  const d = dragRef.current;
                  if (!d.active) return;
                  d.moved = true;
                  setSelected((prev) => {
                    let next = prev;
                    for (const id of [d.startId, s.id]) {
                      if (id && !next.has(id)) {
                        if (next === prev) next = new Set(prev);
                        next.add(id);
                      }
                    }
                    return next;
                  });
                }}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  if (selectMode) toggleSel(s.id);
                  else onSelectSession(s.id);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  openSessionMenu(s, e.clientX, e.clientY);
                }}
                title={
                  selectMode
                    ? '点击选中 / 取消；按住上下拖动可连续选'
                    : `${s.title || '新会话'}${s.count ? ` · ${s.count} 条` : ''}（右键：重命名 / 置顶 / 删除）`
                }
                className={cn(
                  'group relative mb-0.5 flex w-full cursor-default items-center gap-1.5 rounded-md py-[5px] pl-2 pr-6 text-left transition-colors',
                  selectMode
                    ? cn('select-none', selected.has(s.id) ? 'bg-accent-soft' : 'hover:bg-hover')
                    : s.id === activeSessionId ? 'bg-active' : 'hover:bg-hover',
                )}
              >
                {selectMode ? (
                  <span
                    className={cn(
                      'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border transition-colors',
                      selected.has(s.id)
                        ? 'border-accent bg-accent text-white'
                        : 'border-line-strong bg-panel',
                    )}
                  >
                    {selected.has(s.id) ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
                  </span>
                ) : null}
                {s.pinned ? <Pin className="h-3 w-3 shrink-0 text-accent" /> : null}
                {s.favorite ? <Star className="h-3 w-3 shrink-0 fill-accent text-accent" /> : null}
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink">{s.title || '新会话'}</span>
                <span className="shrink-0 text-[10px] tabular-nums text-ink-3 group-hover:hidden">
                  {timeLabel(s.updated_at)}
                </span>
                {!selectMode ? (
                  <button
                    type="button"
                    title="更多操作（右键）"
                    onClick={(e) => {
                      e.stopPropagation();
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      openSessionMenu(s, r.left - 180, r.bottom + 2);
                    }}
                    className="absolute right-1 top-1/2 hidden h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-ink-3 hover:bg-hover hover:text-ink-2 group-hover:flex"
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            ))
          )}
        </div>
      </div>

      <div className="border-t border-line px-2 py-2">
        {navRow('chat', '对话', MessageSquare, 'Ctrl 1')}
        <button
          type="button"
          onClick={() => {
            window.location.href = '/';
          }}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[12.5px] text-ink-2 transition-colors hover:bg-hover active:scale-[0.99]"
        >
          <Users className="h-3.5 w-3.5 text-ink-3" />
          多员工
          <Kbd>Ctrl 2</Kbd>
        </button>
        {navRow('market', '技能市场', Store, 'Ctrl 3')}
        {navRow('settings', '设置', Settings, 'Ctrl ,')}
      </div>
    </aside>
  );
}
