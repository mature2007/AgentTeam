import { useCallback, useState } from 'react';
import { ShieldAlert, Loader2, Lightbulb } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ApprovalCardProps {
  kind?: 'coding' | 'system';
  action?: string;
  description?: string;
  command?: string;
  confirmationId: string;
  onSend: (text: string) => void;
}

type ExplainState = { status: 'idle' } | { status: 'loading' } | { status: 'done'; text: string } | { status: 'error'; text: string };

/**
 * 命令审批卡：执行 / 取消 / 解释这条命令会干什么。
 * 解释走后端 /api/confirm/explain（口语化说明，离线有兜底）。
 */
export function ApprovalCard({ kind = 'coding', action, description, command, confirmationId, onSend }: ApprovalCardProps) {
  const [handled, setHandled] = useState<'confirmed' | 'cancelled' | null>(null);
  const [explain, setExplain] = useState<ExplainState>({ status: 'idle' });

  const requestExplain = useCallback(async () => {
    if (explain.status === 'loading') return;
    setExplain({ status: 'loading' });
    try {
      const r = await fetch('/api/confirm/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: action || '',
          description: description || '',
          command: command || '',
          confirmation_id: confirmationId,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d || (!d.text && !d.detail)) {
        setExplain({ status: 'error', text: '解释服务暂时不可用。' });
        return;
      }
      setExplain({ status: 'done', text: String(d.text || '') });
    } catch {
      setExplain({ status: 'error', text: '解释请求没发出去，检查本机服务是否在运行。' });
    }
  }, [action, description, command, confirmationId, explain.status]);

  if (handled) {
    return (
      <div className="my-2 rounded-card border border-line bg-panel px-3 py-2 text-[12px] text-ink-2">
        {handled === 'confirmed' ? '已确认执行。' : '已取消本次操作。'}
        {confirmationId ? <span className="ml-2 font-mono text-[11px] text-ink-3">{confirmationId}</span> : null}
      </div>
    );
  }

  const explainDeps = [action, description, command, confirmationId, explain.status];

  return (
    <div className="my-2 overflow-hidden rounded-card border border-danger-line bg-danger-soft">
      <div className="flex items-start gap-2.5 px-3.5 pt-3">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-medium text-ink">需要你确认</div>
          <div className="mt-1 rounded-md bg-panel/70 px-2.5 py-1.5 font-mono text-[12px] leading-5 text-ink-2 break-all">
            {command || description || action || '高危操作'}
          </div>
          <div className="mt-1 text-[11.5px] text-ink-3">
            这一步有副作用，执行前先经过你。不确定它是干什么的，先点「解释一下」再决定。
          </div>
        </div>
      </div>

      {explain.status !== 'idle' ? (
        <div className="mx-3.5 mt-2 rounded-md border border-line bg-panel/80 px-2.5 py-2 text-[12.5px] leading-5 text-ink-2">
          {explain.status === 'loading' ? (
            <span className="inline-flex items-center gap-1.5 text-ink-3">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> 正在用白话解释这条命令…
            </span>
          ) : explain.status === 'error' ? (
            <span className="text-danger">{explain.text}</span>
          ) : (
            <div className="whitespace-pre-wrap">
              <div className="mb-1 flex items-center gap-1 text-[11.5px] text-accent">
                <Lightbulb className="h-3 w-3" /> 白话解释
              </div>
              {explain.text}
            </div>
          )}
        </div>
      ) : null}

      <div className="flex items-center gap-2 px-3.5 pb-3 pt-2.5">
        <button
          type="button"
          onClick={requestExplain}
          disabled={explain.status === 'loading'}
          className={cn(
            'inline-flex items-center gap-1 rounded-md border border-line bg-panel px-2.5 py-1.5 text-[12px] text-ink-2 hover:bg-hover',
            explain.status === 'loading' && 'opacity-60',
          )}
        >
          <Lightbulb className="h-3.5 w-3.5" />
          解释一下
        </button>
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => {
            setHandled('cancelled');
            onSend('取消');
          }}
          className="rounded-md border border-line bg-panel px-3 py-1.5 text-[12px] text-ink-2 hover:bg-hover"
        >
          取消
        </button>
        <button
          type="button"
          onClick={() => {
            setHandled('confirmed');
            onSend(kind === 'system' ? '确认' : `确认执行 ${confirmationId}`);
          }}
          className="rounded-md bg-accent px-3 py-1.5 text-[12px] font-medium text-white hover:bg-accent-strong"
        >
          确认执行
        </button>
      </div>
    </div>
  );
}
