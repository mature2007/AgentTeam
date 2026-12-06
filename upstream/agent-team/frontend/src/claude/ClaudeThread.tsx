import {
  ActionBarPrimitive,
  AuiIf,
  ComposerPrimitive,
  ErrorPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  useAui,
  useAuiState,
} from '@assistant-ui/react';
import {
  ArrowUpIcon, AudioLines, Calendar as CalendarIcon, CheckIcon, ChevronDown,
  ClipboardIcon, Code as CodeIcon, CornerUpLeft, Folder, FolderOpen, GraduationCap, Loader2, Monitor,
  Paperclip, PencilIcon, PenLine, PlusIcon, RefreshCwIcon, Sparkle, ThumbsDown, ThumbsUp,
  Trash2, TriangleAlert, X,
} from 'lucide-react';
import { type FC, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { ApprovalCard } from '@/components/ApprovalCard';
import { ModelPicker } from '@/components/ModelPicker';
import { StepList } from '@/components/StepList';
import type { AiState, ProviderRow } from '@/lib/models';
import type { ReplyMeta, StepEvent } from '@/lib/types';
import { setPendingEdit, setPendingFiles } from '@/hooks/useAgent';
import { MarkdownText } from './MarkdownText';

const messageActionButtonClassName =
  'flex size-7 items-center justify-center rounded-md text-ink-2 transition-colors hover:bg-hover hover:text-ink';

export interface ClaudeThreadProps {
  onNotice: (text: string) => void;
  onSend: (text: string) => boolean;
  ai: AiState | null;
  providers: ProviderRow[];
  onSwitchModel: (providerId: string, modelId: string) => Promise<boolean>;
  onManageModels: (providerId?: string) => void;
  permMode?: 'strict' | 'smart' | 'full';
  onOpenSettings: () => void;
  prefill?: { text: string; seq: number };
  sessionId?: string;
  projectTitle?: string;
  onNewChat?: () => void;
  onDeleteMessage?: (text: string) => Promise<boolean>;
}

interface TurnCustom {
  turnId?: string;
  steps?: StepEvent[];
  status?: 'pending' | 'done' | 'error';
  confirmation?: ReplyMeta['coding_confirmation'];
  pending?: ReplyMeta['pending_confirmation'];
}

/** 官方 Claude Clone 的 Thread 结构（claude.tsx），数据层接 Agent Team。 */
export const ClaudeThread: FC<ClaudeThreadProps> = ({
  onNotice,
  onSend,
  ai,
  providers,
  onSwitchModel,
  onManageModels,
  permMode,
  onOpenSettings,
  prefill,
  sessionId,
  projectTitle,
  onNewChat,
  onDeleteMessage,
}) => {
  const [quote, setQuote] = useState<{ text: string; mode: 'insert' | 'edit' } | null>(null);
  return (
    <ThreadPrimitive.Root className="flex h-full flex-col items-stretch bg-paper text-ink">
      <PrefillBridge prefill={prefill} />
      <AuiIf condition={(s) => s.thread.isEmpty}>
        <EmptyState
          onNotice={onNotice}
          ai={ai}
          providers={providers}
          onSwitchModel={onSwitchModel}
          onManageModels={onManageModels}
          permMode={permMode}
          onOpenSettings={onOpenSettings}
          sessionId={sessionId}
          projectTitle={projectTitle}
          onNewChat={onNewChat}
          quote={quote}
          onClearQuote={() => setQuote(null)}
        />
      </AuiIf>

      <AuiIf condition={(s) => !s.thread.isEmpty}>
        <ThreadPrimitive.Viewport className="flex grow flex-col overflow-y-auto px-6 pt-8">
          <ThreadPrimitive.Messages>
            {() => (
              <ChatMessage
                onSend={onSend}
                onNotice={onNotice}
                onQuote={(text, mode) => setQuote({ text, mode })}
                onDelete={onDeleteMessage}
              />
            )}
          </ThreadPrimitive.Messages>

          <ThreadPrimitive.ViewportFooter className="sticky bottom-0 mx-auto mt-auto w-full max-w-3xl bg-gradient-to-b from-transparent  to-paper pt-4 pb-2">
            <Composer
              onNotice={onNotice}
              ai={ai}
              providers={providers}
              onSwitchModel={onSwitchModel}
              onManageModels={onManageModels}
              permMode={permMode}
              onOpenSettings={onOpenSettings}
              sessionId={sessionId}
              projectTitle={projectTitle}
              onNewChat={onNewChat}
              quote={quote}
              onClearQuote={() => setQuote(null)}
            />
            <p className="pt-2 text-center font-sans text-[11px] text-ink-3">
              Agent Team 会尽力核对结果，重要结论请再确认一遍。
            </p>
          </ThreadPrimitive.ViewportFooter>
        </ThreadPrimitive.Viewport>
      </AuiIf>
    </ThreadPrimitive.Root>
  );
};

const PrefillBridge: FC<{ prefill?: { text: string; seq: number } }> = ({ prefill }) => {
  const aui = useAui();
  useEffect(() => {
    if (!prefill?.text) return;
    try {
      aui.composer.setText(prefill.text);
    } catch {
      /* 输入框还没挂上时忽略 */
    }
  }, [prefill, aui]);
  return null;
};

const EmptyState: FC<{
  onNotice: (t: string) => void;
  ai: AiState | null;
  providers: ProviderRow[];
  onSwitchModel: (providerId: string, modelId: string) => Promise<boolean>;
  onManageModels: (providerId?: string) => void;
  permMode?: 'strict' | 'smart' | 'full';
  onOpenSettings: () => void;
  sessionId?: string;
  projectTitle?: string;
  onNewChat?: () => void;
  quote?: { text: string; mode: 'insert' | 'edit' } | null;
  onClearQuote?: () => void;
}> = ({
  onNotice, ai, providers, onSwitchModel, onManageModels, permMode, onOpenSettings,
  sessionId, projectTitle, onNewChat, quote, onClearQuote,
}) => {
  return (
    <div className="flex grow flex-col items-center justify-center px-4">
      <div className="mx-auto flex w-full max-w-[640px] flex-col items-stretch gap-4">
        <div className="flex flex-col items-center gap-1.5 pb-1">
          <div className="flex items-center gap-2 text-[16px] font-semibold tracking-tight text-ink">
            <Sparkle className="size-[15px] fill-accent text-accent" />
            今天想做什么？
          </div>
          <p className="text-[12px] text-ink-3">直接说任务；读文件、跑命令、查表格都可以。</p>
        </div>
        <Composer
          onNotice={onNotice}
          ai={ai}
          providers={providers}
          onSwitchModel={onSwitchModel}
          onManageModels={onManageModels}
          permMode={permMode}
          onOpenSettings={onOpenSettings}
          sessionId={sessionId}
          projectTitle={projectTitle}
          onNewChat={onNewChat}
          quote={quote}
          onClearQuote={onClearQuote}
        />
        <ModeTabs onNotice={onNotice} onManageModels={onManageModels} />
      </div>
    </div>
  );
};

const Composer: FC<{
  onNotice: (t: string) => void;
  ai: AiState | null;
  providers: ProviderRow[];
  onSwitchModel: (providerId: string, modelId: string) => Promise<boolean>;
  onManageModels: (providerId?: string) => void;
  permMode?: 'strict' | 'smart' | 'full';
  onOpenSettings: () => void;
  sessionId?: string;
  projectTitle?: string;
  onNewChat?: () => void;
  quote?: { text: string; mode: 'insert' | 'edit' } | null;
  onClearQuote?: () => void;
}> = ({
  onNotice, ai, providers, onSwitchModel, onManageModels, permMode, onOpenSettings,
  sessionId, projectTitle, onNewChat, quote, onClearQuote,
}) => {
  const running = useAuiState((s) => s.thread.isRunning);
  const [files, setFiles] = useState<string[]>([]);
  const [uploading, setUploading] = useState(0);
  const [percent, setPercent] = useState(0);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // 发送有两条路（按钮 / 回车），都汇到 sendText；附件必须提前进队列。
  useEffect(() => {
    setPendingFiles(files);
  }, [files]);

  // 引用/编辑状态同样要提前进发送队列：编辑模式会先删旧轮再发。
  useEffect(() => {
    setPendingEdit(quote ? { original: quote.text, removeOriginal: quote.mode === 'edit' } : null);
  }, [quote]);

  // 这一轮已经跑起来 = 消息发出去了，附件条和引用条收掉。
  useEffect(() => {
    if (running) {
      setFiles([]);
      onClearQuote?.();
    }
  }, [running, onClearQuote]);

  // 上下文占用：历史 + 模型窗口，后端算好，几秒刷新一次就够。
  useEffect(() => {
    if (!sessionId) {
      setPercent(0);
      return;
    }
    let uid = '';
    try {
      uid = localStorage.getItem('wda_uid') || '';
    } catch {
      uid = '';
    }
    let alive = true;
    const pull = async () => {
      try {
        const r = await fetch(
          `/api/sessions/usage?uid=${encodeURIComponent(uid)}&session_id=${encodeURIComponent(sessionId)}`,
        );
        const d = await r.json().catch(() => ({}));
        if (alive && d.ok) setPercent(Number(d.percent || 0));
      } catch {
        /* 读不到就保持上次数字 */
      }
    };
    void pull();
    const timer = window.setInterval(pull, 8000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [sessionId]);

  const upload = async (list: FileList | null) => {
    if (!list?.length) return;
    const picked = Array.from(list).slice(0, 5);
    setUploading((n) => n + picked.length);
    for (const f of picked) {
      try {
        if (f.size > 30 * 1024 * 1024) {
          onNotice(`${f.name} 超过 30MB，未上传。`);
          continue;
        }
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(f);
        });
        const r = await fetch('/api/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: f.name, data_b64: dataUrl }),
        });
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.ok && d.name) {
          setFiles((prev) => (prev.includes(String(d.name)) ? prev : [...prev, String(d.name)]));
        } else {
          onNotice(`${f.name} 上传失败：${String(d.detail || d.error || r.status)}`);
        }
      } catch {
        onNotice(`${f.name} 上传失败。`);
      } finally {
        setUploading((n) => Math.max(0, n - 1));
      }
    }
  };

  const permLabel = permMode === 'strict' ? '严格' : permMode === 'full' ? '完全访问' : '智能';
  const attachMatch = quote?.text.match(/（已上传附件：([^）]+)）/);
  const attachCount = attachMatch ? attachMatch[1].split('、').filter(Boolean).length : 0;
  const quoteText = quote ? quote.text.replace(/\n*（已上传附件：[^）]+）\s*$/, '') : '';

  return (
    <div className="w-full">
      <ComposerPrimitive.Root className="flex w-full flex-col rounded-2xl border border-line-strong/70 bg-panel shadow-[0_2px_10px_rgba(0,0,0,0.05)]">
        <div className="px-3.5 pt-3 pb-1.5">
          {quote ? (
            <div className="mb-2 flex items-start gap-2 rounded-lg border border-line bg-paper px-2.5 py-2">
              <CornerUpLeft className="mt-0.5 size-3.5 shrink-0 text-ink-3" />
              <div className="min-w-0 flex-1">
                <div className="line-clamp-2 whitespace-pre-wrap break-words text-[12px] text-ink-2">
                  {quoteText}
                </div>
                <div className="mt-0.5 text-[10.5px] text-ink-3">
                  {quote.mode === 'edit' ? '编辑后发送会替换原消息' : '插话：原消息保留'}
                  {attachCount ? ` · +${attachCount} 个附件` : ''}
                </div>
              </div>
              <button
                type="button"
                aria-label="取消引用"
                className="text-ink-3 transition-colors hover:text-ink"
                onClick={() => onClearQuote?.()}
              >
                <X className="size-3.5" />
              </button>
            </div>
          ) : null}
          {files.length || uploading ? (
            <div className="flex flex-wrap gap-1.5 pb-2">
              {files.map((name) => (
                <span
                  key={name}
                  className="inline-flex max-w-[240px] items-center gap-1 rounded-md bg-hover px-2 py-1 text-[11px] text-ink-2"
                >
                  <Paperclip className="size-3 shrink-0" />
                  <span className="truncate">{name}</span>
                  <button
                    type="button"
                    aria-label={`移除附件 ${name}`}
                    className="text-ink-3 hover:text-danger"
                    onClick={() => setFiles((prev) => prev.filter((x) => x !== name))}
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
              {uploading ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-hover px-2 py-1 text-[11px] text-ink-3">
                  <Loader2 className="size-3 animate-spin" /> 上传中…
                </span>
              ) : null}
            </div>
          ) : null}
          <ComposerPrimitive.Input
            placeholder="输入消息，Enter 发送"
            rows={1}
            className="block max-h-72 min-h-7 w-full resize-none bg-transparent font-sans text-[14px] text-ink outline-none placeholder:text-ink-3"
          />
        </div>

        <div className="mx-3.5 border-t border-dashed border-line-strong/60" />

        <div className="flex w-full items-center gap-1.5 px-2.5 py-2">
          <button
            type="button"
            aria-label="新建对话"
            title="新建对话"
            onClick={() => onNewChat?.()}
            className="flex size-7 shrink-0 items-center justify-center rounded-full border border-line-strong/70 text-ink-2 transition-colors hover:bg-hover hover:text-ink active:scale-95"
          >
            <PlusIcon width={15} height={15} />
          </button>
          <button
            type="button"
            aria-label="添加附件"
            title="添加附件（存入收件箱，随消息一起发）"
            onClick={() => fileRef.current?.click()}
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-ink-2 transition-colors hover:bg-hover hover:text-ink active:scale-95"
          >
            <Paperclip width={15} height={15} />
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              void upload(e.target.files);
              e.target.value = '';
            }}
          />

          {permMode ? (
            <button
              type="button"
              onClick={onOpenSettings}
              title="权限档位：严格 / 智能 / 完全访问，点击修改"
              className={cn(
                'flex h-7 items-center gap-1 rounded-md px-1.5 text-[11.5px] transition-colors hover:bg-hover active:scale-95',
                permMode === 'full' ? 'text-danger' : 'text-ink-2 hover:text-ink',
              )}
            >
              {permMode === 'full' ? <TriangleAlert className="size-3.5" /> : null}
              {permLabel}
              <ChevronDown className="size-3 text-ink-3" />
            </button>
          ) : null}

          <div className="ml-auto flex items-center gap-1">
            <ModelPicker
              ai={ai}
              providers={providers}
              onSwitch={onSwitchModel}
              onManage={onManageModels}
              onNotice={onNotice}
            />
            <AuiIf condition={(s) => !s.thread.isRunning}>
              <VoiceButton onNotice={onNotice} />
            </AuiIf>
            <ComposerPrimaryAction />
          </div>
        </div>
      </ComposerPrimitive.Root>

      <div className="flex items-center gap-3 px-1.5 pt-1.5 font-sans text-[11px] text-ink-3">
        <span className="flex items-center gap-1">
          <Monitor className="size-3.5" />
          本地
        </span>
        {projectTitle ? (
          <span className="flex min-w-0 items-center gap-1">
            <Folder className="size-3.5 shrink-0" />
            <span className="truncate">{projectTitle}</span>
          </span>
        ) : null}
        <span className="ml-auto flex items-center gap-1.5" title={`上下文占用约 ${Math.round(percent)}%`}>
          <span className="h-1.5 w-16 overflow-hidden rounded-full bg-line">
            <span
              className="block h-full rounded-full bg-accent transition-[width] duration-300"
              style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
            />
          </span>
          {Math.round(percent)}%
        </span>
      </div>
    </div>
  );
};

/** 语音输入：本机识别（Windows 自带引擎），说完直接填进输入框。 */
const VoiceButton: FC<{ onNotice: (t: string) => void }> = ({ onNotice }) => {
  const aui = useAui();
  const text = useAuiState((s) => s.composer.text);
  const [listening, setListening] = useState(false);

  const listen = async () => {
    if (listening) return;
    setListening(true);
    onNotice('正在听…对着麦克风说（最多 12 秒）。');
    try {
      const r = await fetch('/api/voice/listen', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seconds: 12 }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) {
        onNotice(String(d.detail || d.error || '没听清，再试一次。'));
        return;
      }
      const heard = String(d.text || '').trim();
      if (!heard) {
        onNotice('没听到内容。');
        return;
      }
      const next = (text || '').trim() ? `${text.trimEnd()} ${heard}` : heard;
      try {
        aui.composer.setText(next);
      } catch {
        /* 输入框没挂上时只提示，不吞结果 */
        onNotice(heard);
        return;
      }
      onNotice(`已填入：${heard}`);
    } catch {
      onNotice('语音请求没发出去。');
    } finally {
      setListening(false);
    }
  };

  return (
    <button
      type="button"
      aria-label="语音输入"
      title={listening ? '正在听…' : '语音输入（本机识别）'}
      onClick={() => void listen()}
      className={cn(
        'flex size-7 items-center justify-center rounded-md transition-colors active:scale-95',
        listening ? 'bg-danger-soft text-danger' : 'text-ink-2 hover:bg-hover hover:text-ink',
      )}
    >
      {listening ? <Loader2 className="size-4 animate-spin" /> : <AudioLines className="size-4" />}
    </button>
  );
};

const ComposerPrimaryAction: FC = () => {
  return (
    <>
      <AuiIf condition={(s) => s.thread.isRunning}>
        <ComposerPrimitive.Cancel className="flex size-8 items-center justify-center rounded-[10px] bg-accent text-white transition-colors hover:bg-accent-strong">
          <span className="size-3 rounded-[3px] bg-white" />
        </ComposerPrimitive.Cancel>
      </AuiIf>

      <AuiIf condition={(s) => !s.thread.isRunning && !s.composer.isEmpty}>
        <ComposerPrimitive.Send className="flex size-8 items-center justify-center rounded-[10px] bg-accent text-white transition-colors hover:bg-accent-strong disabled:pointer-events-none disabled:opacity-50">
          <ArrowUpIcon width={16} height={16} />
        </ComposerPrimitive.Send>
      </AuiIf>
    </>
  );
};

const ModeTabs: FC<{ onNotice: (t: string) => void; onManageModels: (providerId?: string) => void }> = ({
  onNotice,
  onManageModels,
}) => {
  const aui = useAui();
  const fill = (text: string) => {
    try {
      aui.composer.setText(text);
    } catch {
      onNotice('输入框暂时不可用。');
    }
  };
  const tabs = [
    { label: '整理资料', Icon: FolderOpen, run: () => fill('帮我整理一下最近的文件') },
    { label: '分析表格', Icon: GraduationCap, run: () => fill('帮我分析这个表格') },
    { label: '协作办事', Icon: CodeIcon, run: () => fill('安排一次多员工协作') },
    { label: '优化提示词', Icon: PenLine, run: () => fill('优化提示词 ') },
    { label: '换个模型', Icon: CalendarIcon, run: () => onManageModels() },
  ];

  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {tabs.map(({ label, Icon, run }) => (
        <button
          key={label}
          type="button"
          onClick={run}
          className="flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px] whitespace-nowrap text-ink-3 transition-colors hover:bg-hover hover:text-ink-2 active:scale-95"
        >
          <Icon className="size-3.5 text-ink-3" />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
};

const ChatMessage: FC<{
  onSend: (text: string) => boolean;
  onNotice: (t: string) => void;
  onQuote?: (text: string, mode: 'insert' | 'edit') => void;
  onDelete?: (text: string) => Promise<boolean>;
}> = ({ onSend, onNotice, onQuote, onDelete }) => {
  const content = useAuiState((s) => s.message.content) as unknown;
  const messageText = typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content.map((p) => (p as { text?: string }).text || '').join('\n')
      : '';
  return (
    <MessagePrimitive.Root className="group/message relative mx-auto flex w-full max-w-[760px] flex-col py-2.5">
      <AuiIf condition={(s) => s.message.role === 'user'}>
        <div className="flex flex-col items-end gap-1">
          <div className="max-w-[80%] rounded-xl bg-bubble px-3.5 py-2 break-words whitespace-pre-wrap font-sans text-[13.5px] leading-relaxed text-ink">
            <MessagePrimitive.Parts>
              {({ part }) => {
                if (part.type === 'text') return <span>{part.text}</span>;
                return null;
              }}
            </MessagePrimitive.Parts>
          </div>
          <ActionBarPrimitive.Root className="-mt-px flex items-center gap-0.5 opacity-0 transition-opacity group-focus-within/message:opacity-100 group-hover/message:opacity-100">
            <ActionBarPrimitive.Copy className={messageActionButtonClassName}>
              <AuiIf condition={(s) => s.message.isCopied}>
                <CheckIcon className="size-4" />
              </AuiIf>
              <AuiIf condition={(s) => !s.message.isCopied}>
                <ClipboardIcon width={16} height={16} />
              </AuiIf>
            </ActionBarPrimitive.Copy>
            <button
              type="button"
              className={messageActionButtonClassName}
              title="插话：把这条消息放回输入框，原消息保留"
              onClick={() => onQuote?.(messageText, 'insert')}
            >
              <CornerUpLeft width={16} height={16} />
            </button>
            <button
              type="button"
              className={messageActionButtonClassName}
              title="编辑重发：替换原消息"
              onClick={() => onQuote?.(messageText, 'edit')}
            >
              <PencilIcon width={16} height={16} />
            </button>
            <button
              type="button"
              className={messageActionButtonClassName}
              title="删除这条消息和它的回复"
              onClick={() => {
                if (!window.confirm('删除这条消息和它的回复？')) return;
                void (async () => {
                  const ok = await onDelete?.(messageText);
                  onNotice(ok ? '已删除该消息。' : '删除失败：会话未就绪或历史里已不存在。');
                })();
              }}
            >
              <Trash2 width={16} height={16} />
            </button>
          </ActionBarPrimitive.Root>
        </div>
      </AuiIf>

      <AuiIf condition={(s) => s.message.role === 'assistant'}>
        <AssistantBody onSend={onSend} onNotice={onNotice} />
      </AuiIf>
    </MessagePrimitive.Root>
  );
};

const AssistantBody: FC<{ onSend: (text: string) => boolean; onNotice: (t: string) => void }> = ({
  onSend,
  onNotice,
}) => {
  const custom = useAuiState((s) => (s.message.metadata?.custom ?? null) as TurnCustom | null);
  const running = custom?.status === 'pending';
  return (
    <div className="flex flex-col">
      {custom?.steps?.length ? <StepList steps={custom.steps} running={running} /> : null}
      <div className="prose-claude text-[14px] leading-[1.75] break-words text-ink">
        <MessagePrimitive.Parts>
          {({ part }) => {
            if (part.type === 'text') return <MarkdownText />;
            return null;
          }}
        </MessagePrimitive.Parts>
      </div>
      {running ? (
        <div className="flex items-center gap-1.5 py-1 font-sans text-[13px] text-ink-3">
          <span className="inline-flex gap-1">
            <i className="thinking-dot h-1.5 w-1.5 rounded-full bg-ink-3" />
            <i className="thinking-dot h-1.5 w-1.5 rounded-full bg-ink-3" />
            <i className="thinking-dot h-1.5 w-1.5 rounded-full bg-ink-3" />
          </span>
          正在处理…
        </div>
      ) : null}
      {custom?.confirmation?.confirmation_id ? (
        <ApprovalCard
          kind="coding"
          action={custom.confirmation.action}
          description={custom.confirmation.description}
          command={custom.confirmation.command}
          confirmationId={custom.confirmation.confirmation_id}
          onSend={onSend}
        />
      ) : null}
      {custom?.pending ? (
        <ApprovalCard
          kind="system"
          action={custom.pending.action}
          description={custom.pending.description}
          command={custom.pending.command}
          confirmationId=""
          onSend={onSend}
        />
      ) : null}
      <MessagePrimitive.Error>
        <ErrorPrimitive.Root className="mt-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 font-sans text-sm text-red-700">
          <ErrorPrimitive.Message className="line-clamp-3" />
        </ErrorPrimitive.Root>
      </MessagePrimitive.Error>
      <ActionBarPrimitive.Root className="mt-2 flex items-center gap-0.5 opacity-0 transition-opacity group-focus-within/message:opacity-100 group-hover/message:opacity-100">
        <ActionBarPrimitive.Copy className={messageActionButtonClassName}>
          <AuiIf condition={(s) => s.message.isCopied}>
            <CheckIcon className="size-4" />
          </AuiIf>
          <AuiIf condition={(s) => !s.message.isCopied}>
            <ClipboardIcon width={16} height={16} />
          </AuiIf>
        </ActionBarPrimitive.Copy>
        <button
          type="button"
          className={messageActionButtonClassName}
          title="有帮助"
          onClick={() => onNotice('反馈已记录（本地）。')}
        >
          <ThumbsUp className="size-4" />
        </button>
        <button
          type="button"
          className={messageActionButtonClassName}
          title="没帮助"
          onClick={() => onNotice('反馈已记录（本地）。')}
        >
          <ThumbsDown className="size-4" />
        </button>
        <button
          type="button"
          className={messageActionButtonClassName}
          title="重新生成"
          onClick={() => onNotice('重新生成还没接上。')}
        >
          <RefreshCwIcon width={16} height={16} />
        </button>
      </ActionBarPrimitive.Root>
    </div>
  );
};
