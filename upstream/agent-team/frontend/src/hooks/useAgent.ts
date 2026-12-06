import { useCallback, useEffect, useRef, useState } from 'react';
import { useExternalStoreRuntime } from '@assistant-ui/react';
import type { ThreadMessageLike } from '@assistant-ui/react';
import { getAgentSocket, type LinkState } from '@/lib/agent-socket';
import type { ServerMsg, TurnItem } from '@/lib/types';

let seq = 0;
const nextTurnId = () => `f-${Date.now()}-${++seq}`;

//: 输入框里已上传、还没随消息发出的文件名。
//: 放在模块级是因为输入框的发送有两条路（按钮 / 回车），
//: 都汇到 sendText 一处消费，避免某一条路把附件丢掉。
let pendingFiles: string[] = [];
export function setPendingFiles(files: string[]) {
  pendingFiles = files;
}

//: 正在编辑/插话的消息。编辑重发要先删旧轮，再发新内容。
let pendingEdit: { original: string; removeOriginal: boolean } | null = null;
export function setPendingEdit(v: { original: string; removeOriginal: boolean } | null) {
  pendingEdit = v;
}

export interface ChatItem {
  kind: 'user' | 'assistant';
  id: string;
  turn: TurnItem;
}

function applyProgress(turn: TurnItem, m: ServerMsg) {
  const kind = m.kind || 'note';
  const text = String(m.text || '');
  const extra = {
    name: m.name || undefined,
    label: m.label || undefined,
    detail: m.detail || undefined,
    employee_id: m.employee_id || undefined,
    task_id: m.task_id || undefined,
    board: m.board || undefined,
    round: m.round || undefined,
  };
  if (kind === 'thinking') {
    const steps = turn.steps.slice();
    const last = steps[steps.length - 1];
    if (last && last.kind === 'thinking') {
      steps[steps.length - 1] = { ...last, text: (last.text || '') + text };
    } else {
      steps.push({ kind: 'thinking', text });
    }
    turn.steps = steps;
    return;
  }
  if (kind === 'tool_end' && m.id) {
    const steps = turn.steps.slice();
    for (let i = steps.length - 1; i >= 0; i--) {
      if (steps[i].kind === 'tool_start' && (steps[i].id || '') === m.id) {
        steps[i] = { ...steps[i], ...extra, ok: m.ok, summary: m.summary, ms: m.ms, status: m.status };
        break;
      }
    }
    turn.steps = steps;
    return;
  }
  turn.steps = [...turn.steps, { kind, text, id: m.id, ok: m.ok, summary: m.summary, ms: m.ms, status: m.status, ...extra }];
}

export function useAgent() {
  const [items, setItems] = useState<ChatItem[]>([]);
  const [link, setLink] = useState<LinkState>('connecting');
  // 启动时**不恢复**上次的会话：界面是空的，模型却接着上次的话往下说，
  // 用户看到的就是「每次打开都把旧上下文带进来」。旧会话在侧边栏里点一下就能回去。
  const [sessionId, setSessionId] = useState<string>('');
  const sessionRef = useRef(sessionId);
  sessionRef.current = sessionId;
  const pendingRef = useRef<string | null>(null);
  const spaceRef = useRef<string>('default');

  useEffect(() => {
    try {
      localStorage.removeItem('wda_session_id');
    } catch {
      /* 本地存储不可用时忽略 */
    }
  }, []);

  const applyServerMsg = useCallback((m: ServerMsg) => {
    const pid = pendingRef.current;
    if (!pid) return;
    if (m.reply_to && m.reply_to !== pid) return;
    setItems((prev) => {
      const idx = prev.findIndex((it) => it.kind === 'assistant' && it.turn.id === pid);
      if (idx < 0) return prev;
      const next = prev.slice();
      const turn: TurnItem = { ...next[idx].turn, steps: next[idx].turn.steps.slice() };
      if (m.type === 'ack') {
        turn.ackText = String(m.text || '')
          .replace(/^收到[，,]?\s*/, '')
          .replace(/[….。]$/, '');
      } else if (m.type === 'progress') {
        applyProgress(turn, m);
      } else if (m.type === 'operation') {
        const op = (m.meta as Record<string, unknown> | undefined)?.operation as
          | { step?: string }
          | undefined;
        const text = String(op?.step || m.text || '').trim();
        if (text) turn.steps = [...turn.steps, { kind: 'note', text }];
      } else if (m.type === 'reply' || m.type === 'error') {
        turn.replyText = String(m.text || '');
        turn.meta = (m.meta as TurnItem['meta']) || null;
        turn.files = m.files || [];
        turn.status = m.type === 'error' ? 'error' : 'done';
        pendingRef.current = null;
      }
      next[idx] = { ...next[idx], turn };
      return next;
    });
  }, []);

  useEffect(() => {
    const sock = getAgentSocket();
    sock.connect();
    const offLink = sock.onLink(setLink);
    const offMsg = sock.onMessage(applyServerMsg);
    return () => {
      offLink();
      offMsg();
    };
  }, [applyServerMsg]);

  // 仅开发环境：?demo=chat / ?demo=approval 注入一屏假数据，
  // 用于无模型时的界面与审批卡验收。生产构建不生效。
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const demo = new URLSearchParams(location.search).get('demo');
    if (!demo) return;
    const mk = (over: Partial<TurnItem>): TurnItem => ({
      id: `demo-${Math.random().toString(36).slice(2, 8)}`,
      userText: '',
      replyText: '',
      steps: [],
      ackText: '',
      meta: null,
      files: [],
      status: 'done',
      ts: Date.now(),
      ...over,
    });
    if (demo === 'chat') {
      const t1 = mk({
        userText: '帮我把这个销售表按地区汇总，顺便说一下哪个区最高',
        replyText:
          '已完成汇总，产出文件在 `数据/工作区/销售汇总.xlsx`。\n\n| 地区 | 销售额 | 占比 |\n|---|---|---|\n| 华东 | 128.6 万 | 42% |\n| 华南 | 96.3 万 | 31% |\n| 华北 | 82.1 万 | 27% |\n\n**华东最高**，三区差距主要来自 3 月的新增订单。\n\n> 已按「地区」去重 12 条重复记录，原始文件备份在 `.backup/`。',
        status: 'done',
        steps: [
          { kind: 'thinking', text: '先找目标文件，确认表头结构，再按地区分组求和。' },
          { kind: 'tool_start', id: 't1', text: 'read_file 销售表.xlsx（预览前 5 行）' },
          { kind: 'tool_start', id: 't1', text: 'read_file 销售表.xlsx（预览前 5 行）', ok: true, summary: '14.2 万行', ms: 38 },
          { kind: 'note', text: '发现有 12 条完全重复的记录，先按订单号去重。' },
          { kind: 'tool_start', id: 't2', text: 'data.pivot 按地区汇总金额' },
          { kind: 'tool_start', id: 't2', text: 'data.pivot 按地区汇总金额', ok: true, summary: '华东 128.6 万 / 华南 96.3 万 / 华北 82.1 万', ms: 412 },
        ],
      });
      setItems([
        { kind: 'user', id: 'du1', turn: t1 },
        { kind: 'assistant', id: 'da1', turn: t1 },
      ]);
    } else if (demo === 'approval') {
      const t2 = mk({
        userText: '帮我设置开机自动同步文件夹',
        replyText: '这一步需要修改注册表来添加开机启动项，属于会改变系统状态的操作，需要你确认后才会执行。',
        status: 'done',
        steps: [{ kind: 'thinking', text: '用户要开机自启，需要写 HKCU Run 键。这是高危操作，走确认闸门。' }],
        meta: {
          coding_confirmation: {
            action: 'fs.patch',
            command:
              'reg add "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" /v FolderSync /d "C:\\Tools\\sync.exe" /f',
            confirmation_id: 'demo-cf-01',
          },
        },
      });
      setItems([
        { kind: 'user', id: 'du2', turn: t2 },
        { kind: 'assistant', id: 'da2', turn: t2 },
      ]);
    }
  }, []);


  const applySession = useCallback((id: string) => {
    setSessionId(id);
  }, []);

  const createSession = useCallback(
    async (spaceId?: string) => {
      try {
        const r = await fetch('/api/sessions/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uid: getAgentSocket().uid, space_id: spaceId || '' }),
        });
        const d = await r.json().catch(() => ({}));
        const id = String(d?.session?.session_id || '');
        if (id) applySession(id);
        return id;
      } catch {
        return '';
      }
    },
    [applySession],
  );

  const sendText = useCallback(
    (text: string) => {
      const t = text.trim();
      if (!t) return false;
      const sock = getAgentSocket();
      if (sock.state !== 'online') return false;
      // 附件随这一轮发出；模型只看得到文字，所以把文件名一并写进正文，
      // 它才知道去收件箱读哪个文件。
      const files = pendingFiles;
      pendingFiles = [];
      const edit = pendingEdit;
      pendingEdit = null;
      const withFiles = files.length ? `${t}\n\n（已上传附件：${files.join('、')}）` : t;
      const id = nextTurnId();
      const turn: TurnItem = {
        id,
        userText: withFiles,
        replyText: '',
        steps: [],
        ackText: '',
        meta: null,
        files: [],
        status: 'pending',
        ts: Date.now(),
      };
      pendingRef.current = id;
      setItems((prev) => {
        let base = prev;
        if (edit?.removeOriginal) {
          const victims = new Set(
            prev
              .filter((it) => it.kind === 'user' && it.turn.userText === edit.original)
              .map((it) => it.turn.id),
          );
          if (victims.size) base = prev.filter((it) => !victims.has(it.turn.id));
        }
        return [
          ...base,
          { kind: 'user', id: `u-${id}`, turn },
          { kind: 'assistant', id: `a-${id}`, turn },
        ];
      });
      const run = async () => {
        if (edit?.removeOriginal) {
          try {
            await fetch('/api/sessions/messages/delete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                uid: sock.uid,
                session_id: sessionRef.current,
                content: edit.original,
              }),
            });
          } catch {
            /* 历史删不掉也照常发新内容 */
          }
        }
        const sid = sessionRef.current || (await createSession(spaceRef.current));
        sock.send({ id, text: withFiles, session_id: sid || sessionRef.current, meta: {}, files });
      };
      void run();
      return true;
    },
    [createSession],
  );

  const deleteMessage = useCallback(async (text: string) => {
    const t = text.trim();
    const sid = sessionRef.current;
    if (!t || !sid) return false;
    try {
      const sock = getAgentSocket();
      const r = await fetch('/api/sessions/messages/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: sock.uid, session_id: sid, content: t }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) return false;
      setItems((prev) => {
        const victims = new Set(
          prev
            .filter((it) => it.kind === 'user' && it.turn.userText === t)
            .map((it) => it.turn.id),
        );
        return victims.size ? prev.filter((it) => !victims.has(it.turn.id)) : prev;
      });
      return true;
    } catch {
      return false;
    }
  }, []);

  // 服务端可能把这条消息落进了另一个会话（比如前端带的 id 已失效），
  // 回复里带真实 session_id 就采纳它，否则下一句话又会开一个新会话。
  useEffect(() => {
    const sock = getAgentSocket();
    return sock.onMessage((m) => {
      const sid = String((m.meta as { session_id?: string } | undefined)?.session_id || '');
      if (sid && sid !== sessionRef.current) applySession(sid);
    });
  }, [applySession]);

  const loadSession = useCallback(
    async (id: string) => {
      pendingRef.current = null;
      if (!id) {
        setItems([]);
        applySession('');
        return;
      }
      try {
        const uid = getAgentSocket().uid;
        const r = await fetch(
          `/api/sessions/detail?uid=${encodeURIComponent(uid)}&session_id=${encodeURIComponent(id)}`,
        );
        const d = await r.json();
        const hist: { role: string; content: string }[] = d.ok ? d.history || [] : [];
        const next: ChatItem[] = [];
        let curTurn: TurnItem | null = null;
        for (const m of hist) {
          if (m.role === 'user') {
            curTurn = {
              id: `h-${next.length}`,
              userText: String(m.content || ''),
              replyText: '',
              steps: [],
              ackText: '',
              meta: null,
              files: [],
              status: 'done',
              ts: Date.now(),
            };
            next.push({ kind: 'user', id: `hu-${next.length}`, turn: curTurn });
            next.push({ kind: 'assistant', id: `ha-${next.length}`, turn: curTurn });
          } else if (m.role === 'assistant') {
            if (curTurn) {
              curTurn.replyText = String(m.content || '');
            } else {
              curTurn = {
                id: `h-${next.length}`,
                userText: '',
                replyText: String(m.content || ''),
                steps: [],
                ackText: '',
                meta: null,
                files: [],
                status: 'done',
                ts: Date.now(),
              };
              next.push({ kind: 'assistant', id: `ha-${next.length}`, turn: curTurn });
            }
          }
        }
        setItems(next);
        applySession(id);
      } catch {
        /* 历史读不到就保留当前内容 */
      }
    },
    [applySession],
  );

  const newSession = useCallback(
    async (spaceId?: string) => {
      pendingRef.current = null;
      setItems([]);
      applySession('');
      return createSession(spaceId);
    },
    [applySession, createSession],
  );

  const stop = useCallback(async () => {
    const pid = pendingRef.current;
    if (!pid) return;
    const sock = getAgentSocket();
    try {
      await fetch('/api/abort', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ turn_id: pid, uid: sock.uid }),
      });
    } catch {
      // 断开时停止请求失败是预期内：连接恢复后由后端超时兜底
    }
  }, []);

  const isRunning = items.some((it) => it.kind === 'assistant' && it.turn.status === 'pending');

  const runtime = useExternalStoreRuntime<ChatItem>({
    messages: items,
    isRunning,
    convertMessage: (item): ThreadMessageLike => {
      if (item.kind === 'user') {
        return { id: item.id, role: 'user', content: item.turn.userText };
      }
      return {
        id: item.id,
        role: 'assistant',
        content: item.turn.replyText ? [{ type: 'text', text: item.turn.replyText }] : [],
        status:
          item.turn.status === 'pending'
            ? { type: 'running' }
            : item.turn.status === 'error'
              ? { type: 'incomplete', reason: 'error' }
              : { type: 'complete', reason: 'stop' },
        metadata: {
          custom: {
            turnId: item.turn.id,
            steps: item.turn.steps,
            status: item.turn.status,
            confirmation: item.turn.meta?.coding_confirmation ?? null,
            pending: item.turn.meta?.pending_confirmation ?? null,
          },
        },
      };
    },
    onCancel: async () => {
      await stop();
    },
    onNew: async (msg) => {
      const text = msg.content
        .filter((p): p is Extract<typeof p, { type: 'text' }> => p.type === 'text')
        .map((p) => p.text)
        .join('\n');
      sendText(text);
    },
  });

  const setSpace = useCallback((slug: string) => {
    spaceRef.current = slug || 'default';
  }, []);

  return { items, link, sendText, stop, isRunning, runtime, sessionId, loadSession, newSession, setSpace, deleteMessage };
}
