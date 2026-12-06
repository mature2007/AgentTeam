import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Loader2, MessageSquarePlus, Square, Users, X, Check, Trophy, MessagesSquare, Send, Trash2,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface ForumRoom {
  id: string;
  topic: string;
  status: string;
  alive: boolean;
  mode?: string;
  speaker_no?: number;
  round_no?: number;
  max_rounds?: number;
  updated_at?: number;
}

interface SpeakerInfo {
  key?: string;
  label?: string;
  angle?: string;
  persona?: string;
}

interface ChatLine {
  at?: number;
  role?: 'host' | 'human' | 'speaker' | 'system';
  key?: string;
  label?: string;
  angle?: string;
  text?: string;
}

interface ForumRound {
  id?: number | string;
  label?: string;
  phase?: 'answer' | 'review' | 'vote';
  answers?: { label?: string; text?: string; failed?: boolean }[];
  reviews?: { label?: string; text?: string; why?: string; choose?: string }[];
  votes?: { label?: string; choose?: string; second?: string; why?: string; failed?: boolean }[];
}

interface ForumDetail extends ForumRoom {
  constraints?: string;
  done_when?: string;
  notes?: { note?: string }[];
  rounds?: ForumRound[];
  timeline?: ChatLine[];
  speakers?: SpeakerInfo[];
  verdict?: { decided?: boolean; winner_text?: string };
  summary?: string;
  reason?: string;
}

const STATUS: Record<string, { text: string; cls: string }> = {
  running: { text: '正在讨论', cls: 'text-accent border-accent/30 bg-accent-soft' },
  idle: { text: '等你开口', cls: 'text-ink-2 border-line bg-paper' },
  decided: { text: '达成共识', cls: 'text-ok border-ok-line bg-ok-soft' },
  tie: { text: '尚无共识', cls: 'text-danger border-danger-line bg-danger-soft' },
  failed: { text: '未完成', cls: 'text-danger border-danger-line bg-danger-soft' },
  cancelled: { text: '已停止', cls: 'text-ink-3 border-line bg-paper' },
};

const PERSPECTIVES = ['产品经理', '工程师', '设计师', '用户', '投资人', '唱反调', '中立顾问'];

const AVATAR_COLORS = [
  ['#e8ded2', '#8a5a3b'],
  ['#dbe7dc', '#3f6b4a'],
  ['#dce4f0', '#3d5a86'],
  ['#ece0ea', '#74476f'],
  ['#f0e6d2', '#8a6d2f'],
  ['#d8e8e6', '#2f6b63'],
  ['#f0dcdc', '#8a3f3f'],
  ['#e0e0ee', '#4a4a7a'],
] as const;

function avatarFor(label: string) {
  let h = 0;
  for (let i = 0; i < label.length; i++) h = (h * 31 + label.charCodeAt(i)) >>> 0;
  const [bg, fg] = AVATAR_COLORS[h % AVATAR_COLORS.length];
  return { bg, fg, initial: label.replace(/·.*$/, '').slice(0, 1) || '人' };
}

const uid = () => {
  try {
    return localStorage.getItem('wda_uid') || '';
  } catch {
    return '';
  }
};

const timeOf = (ts?: number) => {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

function RoundCard({ round }: { round: ForumRound }) {
  const phase = round.phase;
  return (
    <div className="my-3 rounded-card border border-line bg-panel">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2 text-[12px] text-ink-2">
        <MessagesSquare className="h-3.5 w-3.5 text-ink-3" />
        {round.label || `第 ${Number(round.id ?? 0) + 1} 轮`}
        <span className="text-ink-3">
          {phase === 'answer' ? '各自作答' : phase === 'review' ? '匿名互评' : phase === 'vote' ? '投票' : ''}
        </span>
      </div>
      <div className="px-4 py-3">
        {round.answers?.length ? (
          <div className="grid grid-cols-1 gap-2">
            {round.answers.map((a, i) => (
              <div key={i} className="rounded-lg bg-hover px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-ink-2">
                  {a.failed ? <X className="h-3 w-3 text-danger" /> : <span className="h-1.5 w-1.5 rounded-full bg-ok" />}
                  {a.label || `发言人 ${i + 1}`}
                </div>
                <div className="mt-1 whitespace-pre-wrap text-[12.5px] leading-5 text-ink-2">{a.text}</div>
              </div>
            ))}
          </div>
        ) : null}
        {round.reviews?.length ? (
          <div className="mt-2 space-y-1.5">
            {round.reviews.map((r, i) => (
              <div key={i} className="rounded-lg border border-line/70 px-3 py-2 text-[12.5px] leading-5 text-ink-2">
                <b className="font-medium">{r.label || '评审'}</b>
                {r.choose ? <span className="ml-1.5 rounded-full border border-line px-1.5 py-0.5 text-[10.5px] text-ink-3">投给 {r.choose}</span> : null}
                <div className="mt-0.5 whitespace-pre-wrap">{r.text}</div>
              </div>
            ))}
          </div>
        ) : null}
        {round.votes?.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {round.votes.map((v, i) => (
              <span key={i} className="inline-flex items-center gap-1 rounded-full border border-line bg-panel px-2.5 py-1 text-[11.5px] text-ink-2">
                <Check className="h-3 w-3 text-ok" />
                {v.label} → {v.choose || '弃权'}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ChatLineView({ line }: { line: ChatLine }) {
  const role = line.role || 'speaker';
  if (role === 'host' || role === 'system') {
    return (
      <div className="my-2 flex justify-center">
        <span className={cn(
          'max-w-[80%] rounded-full px-3 py-1 text-center text-[11.5px]',
          role === 'host' ? 'bg-active text-ink-2' : 'border border-line text-ink-3',
        )}>
          {line.text}
        </span>
      </div>
    );
  }
  if (role === 'human') {
    return (
      <div className="mt-3 flex items-start justify-end gap-2">
        <div className="max-w-[82%]">
          <div className="mb-1 text-right text-[10.5px] text-ink-3">我 · {timeOf(line.at)}</div>
          <div className="whitespace-pre-wrap rounded-xl rounded-tr-sm bg-accent-soft px-3.5 py-2 text-[13px] leading-[1.7] text-ink">
            {line.text}
          </div>
        </div>
        <span className="mt-4 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-[11.5px] font-medium text-paper">
          我
        </span>
      </div>
    );
  }
  const label = line.label || '发言人';
  const av = avatarFor(label);
  return (
    <div className="mt-3 flex items-start gap-2">
      <span
        className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11.5px] font-semibold"
        style={{ background: av.bg, color: av.fg }}
      >
        {av.initial}
      </span>
      <div className="min-w-0 max-w-[82%]">
        <div className="mb-0.5 flex items-center gap-1.5">
          <span className="text-[12px] font-medium text-ink">{label}</span>
          {line.angle ? (
            <span className="rounded-full border border-line px-1.5 py-px text-[10px] text-ink-3">{line.angle}</span>
          ) : null}
          <span className="text-[10px] tabular-nums text-ink-3">{timeOf(line.at)}</span>
        </div>
        <div className="whitespace-pre-wrap rounded-xl rounded-tl-sm bg-hover px-3.5 py-2 text-[13px] leading-[1.7] text-ink-2">
          {line.text}
        </div>
      </div>
    </div>
  );
}

export function ForumView({ onNotice }: { onNotice: (t: string) => void }) {
  const [mounted, setMounted] = useState<boolean | null>(null);
  const [rooms, setRooms] = useState<ForumRoom[]>([]);
  const [roomFilter, setRoomFilter] = useState('');
  const [active, setActive] = useState('');
  const [detail, setDetail] = useState<ForumDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [composer, setComposer] = useState(false);
  const [topic, setTopic] = useState('');
  const [background, setBackground] = useState('');
  const [perspective, setPerspective] = useState('产品经理');
  const [count, setCount] = useState(4);
  const [mode, setMode] = useState<'shared' | 'custom'>('shared');
  const [members, setMembers] = useState<{ name: string; angle: string }[]>([
    { name: '林小满', angle: '产品经理' },
    { name: '赵工', angle: '工程师' },
    { name: '许愿', angle: '用户' },
  ]);
  const [starting, setStarting] = useState(false);
  const [saying, setSaying] = useState(false);
  const [say, setSay] = useState('');
  const activeRef = useRef('');
  activeRef.current = active;
  const feedRef = useRef<HTMLDivElement>(null);

  const loadRooms = useCallback(async () => {
    try {
      const r = await fetch(`/api/forum?uid=${encodeURIComponent(uid())}`);
      const d = await r.json();
      if (!d.ok) {
        onNotice(String(d.detail || '聊天室读取失败'));
        return;
      }
      setMounted(!!d.mounted);
      setRooms(d.rooms || []);
    } catch {
      onNotice('聊天室接口连不上。');
    }
  }, [onNotice]);

  const loadDetail = useCallback(async (id: string) => {
    if (!id) return;
    try {
      const r = await fetch(`/api/forum/detail?uid=${encodeURIComponent(uid())}&room_id=${encodeURIComponent(id)}`);
      const d = await r.json();
      if (!d.ok || !d.room) return;
      if (activeRef.current === id) setDetail(d.room);
    } catch {
      /* 轮询失败下一轮再试 */
    }
  }, []);

  useEffect(() => {
    void loadRooms();
    const t = window.setInterval(() => void loadRooms(), 5000);
    return () => window.clearInterval(t);
  }, [loadRooms]);

  useEffect(() => {
    if (!active) return;
    setLoadingDetail(true);
    void loadDetail(active).finally(() => setLoadingDetail(false));
    const t = window.setInterval(() => void loadDetail(active), detail?.alive ? 1500 : 3000);
    return () => window.clearInterval(t);
  }, [active, loadDetail, detail?.alive]);

  // 新消息进来时贴底
  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [detail?.timeline?.length]);

  const start = async () => {
    if (!topic.trim()) return;
    setStarting(true);
    try {
      const body: Record<string, unknown> = {
        uid: uid(),
        topic: topic.trim(),
        background: background.trim(),
      };
      if (mode === 'custom') {
        body.participants = members
          .filter((m) => m.name.trim())
          .map((m) => ({ name: m.name.trim(), angle: m.angle }));
      } else {
        body.perspective = perspective;
        body.count = count;
      }
      const r = await fetch('/api/forum/discuss', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) {
        onNotice(String(d.detail || '发起失败'));
        return;
      }
      setComposer(false);
      setTopic('');
      setBackground('');
      onNotice('讨论开始了，随时可以插话。');
      await loadRooms();
      setActive(String(d.room_id));
    } catch {
      onNotice('发起请求没发出去。');
    } finally {
      setStarting(false);
    }
  };

  const sendSay = async () => {
    const text = say.trim();
    if (!text || !active || saying) return;
    setSaying(true);
    try {
      const r = await fetch('/api/forum/say', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: uid(), room_id: active, text }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) {
        onNotice(String(d.detail || '插话没发出去'));
        return;
      }
      setSay('');
      void loadDetail(active);
    } catch {
      onNotice('插话请求没发出去。');
    } finally {
      setSaying(false);
    }
  };

  const stop = async () => {
    if (!active) return;
    try {
      const r = await fetch('/api/forum/stop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: uid(), room_id: active }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) onNotice(String(d.detail || '没有可停止的讨论'));
      else onNotice('已请求停止。');
      void loadDetail(active);
    } catch {
      onNotice('停止请求没发出去。');
    }
  };

  const copyMinutes = async () => {
    if (!detail) return;
    const lines = [`# 讨论纪要 · ${detail.topic}`, ''];
    if (detail.timeline?.length) {
      for (const m of detail.timeline) {
        const who = m.role === 'host' ? '主持人' : m.role === 'human' ? '我' : m.label || '';
        lines.push(`${who}：${m.text || ''}`);
      }
    } else {
      if (detail.summary) lines.push(detail.summary, '');
      if (detail.verdict?.winner_text) lines.push(`结论：${detail.verdict.winner_text}`, '');
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onNotice('纪要已复制到剪贴板。');
    } catch {
      onNotice('复制失败，剪贴板不可用。');
    }
  };

  const isChat = (detail?.mode || 'debate') === 'chat';
  const chatLines = useMemo(() => detail?.timeline || [], [detail?.timeline]);

  if (mounted === false) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="rounded-card border border-danger-line bg-danger-soft px-5 py-4 text-[13px] text-danger">
          聊天室插件没挂上（配置里 slots.forum 被关掉了）。
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full">
      <aside className="flex w-[240px] shrink-0 flex-col border-r border-line bg-panel">
        <div className="flex items-center justify-between px-3 pb-2 pt-3">
          <span className="text-[12px] font-medium text-ink-2">讨论记录</span>
          <button
            type="button"
            onClick={() => setComposer(true)}
            className="inline-flex items-center gap-1 rounded-md border border-line bg-panel px-2 py-1 text-[12px] font-medium text-ink transition-colors hover:bg-hover active:scale-95"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" /> 新议题
          </button>
        </div>
        <div className="px-3 pb-2">
          <div className="flex items-center gap-1.5 rounded-md border border-line bg-panel px-2 py-1">
            <input
              value={roomFilter}
              onChange={(e) => setRoomFilter(e.target.value)}
              placeholder="搜索讨论…"
              className="w-full min-w-0 bg-transparent font-sans text-[12px] focus:outline-none"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-2 pb-3">
          {rooms.length === 0 ? (
            <div className="px-2 py-6 text-center text-[12px] leading-5 text-ink-3">
              还没有讨论。
              <br />
              点「新议题」，拉几个人进来聊。
            </div>
          ) : (
            rooms
              .filter((r) => !roomFilter.trim() || r.topic.toLowerCase().includes(roomFilter.trim().toLowerCase()))
              .map((room) => {
                const st = STATUS[room.status] || { text: room.status, cls: 'text-ink-3 border-line bg-paper' };
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => setActive(room.id)}
                    className={cn(
                      'mb-1 w-full rounded-md px-2 py-1.5 text-left transition-colors active:scale-[0.99]',
                      active === room.id ? 'bg-active' : 'hover:bg-hover',
                    )}
                  >
                    <div className="truncate text-[12.5px] text-ink">{room.topic}</div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <span className={cn('rounded-full border px-1.5 py-px text-[10px]', st.cls)}>{st.text}</span>
                      <span className="text-[10.5px] text-ink-3">
                        {room.speaker_no || 0} 人{room.mode === 'chat' ? '' : ` · ${room.round_no || 0}/${room.max_rounds || 0} 轮`}
                      </span>
                    </div>
                  </button>
                );
              })
          )}
        </div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        {!active ? (
          <div className="flex h-full flex-col items-center justify-center text-ink-3">
            <Users className="h-7 w-7" strokeWidth={1.5} />
            <div className="mt-3 text-[12.5px]">左侧选一间讨论，或者开一个新议题。</div>
          </div>
        ) : loadingDetail && !detail ? (
          <div className="flex h-full items-center justify-center text-[12.5px] text-ink-3">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> 正在读房间…
          </div>
        ) : detail ? (
          <>
            <div className="flex items-center gap-2 border-b border-line px-5 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[13.5px] font-medium">{detail.topic}</span>
                  <span className={cn(
                    'shrink-0 rounded-full border px-1.5 py-px text-[10px]',
                    (STATUS[detail.status] || STATUS.idle).cls,
                  )}>
                    {(STATUS[detail.status] || STATUS.idle).text}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-3">
                  <span>{detail.speaker_no || detail.speakers?.length || 0} 位与会者</span>
                  {isChat ? <span>· 群聊，随时可插话</span> : null}
                </div>
              </div>
              {(detail.alive || detail.status === 'running') && (
                <button
                  type="button"
                  onClick={() => void stop()}
                  className="inline-flex items-center gap-1 rounded-md border border-danger-line bg-panel px-2.5 py-1.5 text-[12px] text-danger hover:bg-danger-soft active:scale-95"
                >
                  <Square className="h-3 w-3" /> 停止
                </button>
              )}
              <button
                type="button"
                onClick={() => void copyMinutes()}
                className="rounded-md border border-line bg-panel px-2.5 py-1.5 text-[12px] text-ink-2 hover:bg-hover active:scale-95"
              >
                复制纪要
              </button>
            </div>

            <div ref={feedRef} className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
              <div className="mx-auto max-w-[760px]">
                {isChat ? (
                  <>
                    {chatLines.map((line, i) => (
                      <ChatLineView key={i} line={line} />
                    ))}
                    {detail.status === 'running' ? (
                      <div className="mt-3 flex items-center gap-1.5 text-[12px] text-ink-3">
                        <span className="inline-flex gap-1">
                          <i className="thinking-dot h-1.5 w-1.5 rounded-full bg-ink-3" />
                          <i className="thinking-dot h-1.5 w-1.5 rounded-full bg-ink-3" />
                          <i className="thinking-dot h-1.5 w-1.5 rounded-full bg-ink-3" />
                        </span>
                        正在发言…你现在插话，下一句就会接你。
                      </div>
                    ) : null}
                  </>
                ) : (
                  <>
                    {detail.verdict?.winner_text ? (
                      <div className="mb-3 flex items-start gap-2 rounded-card border border-ok-line bg-ok-soft px-4 py-3">
                        <Trophy className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
                        <div>
                          <div className="text-[12px] font-medium text-ok">结论</div>
                          <div className="mt-0.5 whitespace-pre-wrap text-[13px] leading-6 text-ink">
                            {detail.verdict.winner_text}
                          </div>
                        </div>
                      </div>
                    ) : null}
                    {(detail.rounds || []).map((round, i) => (
                      <RoundCard key={round.id ?? i} round={round} />
                    ))}
                    {detail.alive && detail.status === 'running' ? (
                      <div className="flex items-center gap-1.5 py-2 text-[12px] text-ink-3">
                        <span className="inline-flex gap-1">
                          <i className="thinking-dot h-1.5 w-1.5 rounded-full bg-ink-3" />
                          <i className="thinking-dot h-1.5 w-1.5 rounded-full bg-ink-3" />
                          <i className="thinking-dot h-1.5 w-1.5 rounded-full bg-ink-3" />
                        </span>
                        讨论进行中…
                      </div>
                    ) : null}
                    {detail.summary ? (
                      <div className="mt-3 rounded-card border border-line bg-panel px-4 py-3">
                        <div className="text-[12px] font-medium text-ink-2">讨论小结</div>
                        <div className="mt-1 whitespace-pre-wrap text-[13px] leading-6 text-ink">{detail.summary}</div>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            </div>

            {isChat ? (
              <div className="border-t border-line px-5 py-2.5">
                <div className="mx-auto flex max-w-[760px] items-end gap-2">
                  <textarea
                    value={say}
                    onChange={(e) => setSay(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        void sendSay();
                      }
                    }}
                    rows={1}
                    placeholder="插一句话…（Enter 发送，Shift+Enter 换行）"
                    className="max-h-32 min-h-[36px] w-full resize-none rounded-lg border border-line bg-panel px-3 py-2 text-[13px] leading-5 focus:border-accent focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void sendSay()}
                    disabled={!say.trim() || saying}
                    className={cn(
                      'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-white transition-colors hover:bg-accent-strong active:scale-95',
                      (!say.trim() || saying) && 'opacity-40',
                    )}
                  >
                    {saying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </section>

      {composer ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-6" onClick={() => setComposer(false)}>
          <div
            className="w-full max-w-[600px] rounded-2xl border border-line bg-paper p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center">
              <h3 className="text-[16px] font-semibold">新议题</h3>
              <button
                type="button"
                onClick={() => setComposer(false)}
                className="ml-auto flex h-7 w-7 items-center justify-center rounded-lg text-ink-3 hover:bg-bubble active:scale-95"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="mt-3 block text-[12px] text-ink-2">聊什么</label>
            <textarea
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              rows={2}
              placeholder="例：新用户第一天的体验里，最该先改哪一处？"
              className="mt-1 w-full resize-none rounded-lg border border-line bg-panel px-3 py-2 text-[13px] leading-5 focus:border-accent focus:outline-none"
            />

            <div className="mt-3 flex items-center gap-2">
              <span className="text-[12px] text-ink-2">视角</span>
              <div className="flex overflow-hidden rounded-md border border-line text-[11.5px]">
                {([['shared', '统一视角'], ['custom', '每人自定义']] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMode(id)}
                    className={cn('px-2.5 py-1 transition-colors', mode === id ? 'bg-active text-ink' : 'bg-panel text-ink-3 hover:text-ink-2')}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-ink-3">
                {mode === 'shared' ? '所有人都站在同一个角度' : '每个人的角度分开设置'}
              </span>
            </div>

            {mode === 'shared' ? (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {PERSPECTIVES.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPerspective(p)}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-[11.5px] transition-colors',
                      perspective === p ? 'border-accent bg-accent-soft text-ink' : 'border-line text-ink-3 hover:bg-hover',
                    )}
                  >
                    {p}
                  </button>
                ))}
                <span className="ml-2 text-[11.5px] text-ink-3">人数</span>
                <select
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="rounded-md border border-line bg-panel px-2 py-1 text-[12px] focus:border-accent focus:outline-none"
                >
                  {[2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>{n} 位</option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="mt-2 space-y-1.5">
                {members.map((m, i) => (
                  <div key={i} className="flex items-center gap-1.5">
                    <input
                      value={m.name}
                      onChange={(e) => setMembers((prev) => prev.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                      placeholder="名字"
                      className="w-[120px] rounded-md border border-line bg-panel px-2 py-1 text-[12px] focus:border-accent focus:outline-none"
                    />
                    <select
                      value={m.angle}
                      onChange={(e) => setMembers((prev) => prev.map((x, j) => (j === i ? { ...x, angle: e.target.value } : x)))}
                      className="flex-1 rounded-md border border-line bg-panel px-2 py-1 text-[12px] focus:border-accent focus:outline-none"
                    >
                      {PERSPECTIVES.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setMembers((prev) => prev.filter((_, j) => j !== i))}
                      disabled={members.length <= 2}
                      className="flex h-6 w-6 items-center justify-center rounded text-ink-3 hover:bg-hover hover:text-danger disabled:opacity-30"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
                {members.length < 6 ? (
                  <button
                    type="button"
                    onClick={() => setMembers((prev) => [...prev, { name: '', angle: '中立顾问' }])}
                    className="text-[11.5px] text-accent hover:underline"
                  >
                    + 再加一位
                  </button>
                ) : null}
              </div>
            )}

            <label className="mt-3 block text-[12px] text-ink-2">背景资料（可选）</label>
            <textarea
              value={background}
              onChange={(e) => setBackground(e.target.value)}
              rows={2}
              placeholder="粘贴业务背景或需要参考的文本，会发给每位与会者"
              className="mt-1 w-full resize-none rounded-lg border border-line bg-panel px-3 py-2 text-[13px] leading-5 focus:border-accent focus:outline-none"
            />

            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void start()}
                disabled={starting || !topic.trim()}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md bg-accent px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-colors hover:bg-accent-strong active:scale-[0.98]',
                  (starting || !topic.trim()) && 'opacity-50',
                )}
              >
                {starting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                拉他们进来聊
              </button>
              <button
                type="button"
                onClick={() => setComposer(false)}
                className="rounded-md border border-line bg-panel px-3 py-1.5 text-[12.5px] text-ink-2 hover:bg-hover active:scale-95"
              >
                取消
              </button>
              <span className="ml-auto text-[11px] text-ink-3">开好后你随时能插话，他们会一条条回应。</span>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
