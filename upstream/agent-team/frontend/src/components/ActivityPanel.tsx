import {
  Bot, Terminal, FileCheck2, Globe, Link2, X, Loader2, CheckCircle2, AlertCircle, CircleDot,
} from 'lucide-react';
import { classify, toolLabel, type ActivityItem } from '@/lib/activity';

interface ActivityPanelProps {
  items: ActivityItem[];
  files: { name: string; url: string }[];
  texts?: string[];
  loading?: boolean;
  onClose: () => void;
  onNotice: (text: string) => void;
}

function msLabel(ms?: number) {
  if (ms == null) return '';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function Row({ item, onNotice }: { item: ActivityItem; onNotice: (t: string) => void }) {
  const state = item.running ? 'running' : item.ok === false || item.status === 'failed' ? 'failed' : 'ok';
  return (
    <button
      type="button"
      onClick={() => onNotice(item.text ? `${toolLabel(item.tool)}：${item.text}` : toolLabel(item.tool))}
      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-hover"
      title={item.text || toolLabel(item.tool)}
    >
      {state === 'running' ? (
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-accent" />
      ) : state === 'failed' ? (
        <AlertCircle className="h-3.5 w-3.5 shrink-0 text-danger" />
      ) : (
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-ok" />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12.5px] text-ink">{toolLabel(item.tool)}</span>
        {item.text ? <span className="block truncate text-[11px] text-ink-3">{item.text}</span> : null}
      </span>
      {item.employeeId ? (
        <span className="shrink-0 rounded border border-line px-1 py-px text-[10px] text-ink-3">{item.employeeId}</span>
      ) : null}
      <span className="shrink-0 text-[10.5px] tabular-nums text-ink-3">{msLabel(item.ms)}</span>
    </button>
  );
}

function Section({
  title, icon: Icon, count, children, empty,
}: {
  title: string;
  icon: typeof Bot;
  count: number;
  children: React.ReactNode;
  empty: string;
}) {
  return (
    <div className="border-b border-line px-2 py-2.5 last:border-b-0">
      <div className="flex items-center gap-1.5 px-2 pb-1">
        <Icon className="h-3.5 w-3.5 text-ink-3" />
        <span className="text-[11.5px] text-ink-3">{title}</span>
        <span className="ml-auto text-[11px] tabular-nums text-ink-3">{count}</span>
      </div>
      {count === 0 ? <div className="px-2 py-1 text-[11.5px] text-ink-3">{empty}</div> : children}
    </div>
  );
}

export function ActivityPanel({ items, files, texts = [], loading, onClose, onNotice }: ActivityPanelProps) {
  const s = classify(items, texts);
  return (
    <aside className="flex w-[300px] shrink-0 flex-col border-l border-line bg-panel">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line px-3">
        <span className="text-[12.5px] font-medium text-ink">执行详情</span>
        <span className="rounded-full border border-line px-1.5 py-px text-[10px] text-ink-3">
          {items.length} 步
        </span>
        <button
          type="button"
          onClick={onClose}
          title="收起（Ctrl+Shift+A）"
          className="ml-auto flex h-7 w-7 items-center justify-center rounded-md text-ink-3 hover:bg-hover hover:text-ink-2"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-[12.5px] text-ink-3">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> 正在读执行记录…
          </div>
        ) : items.length === 0 ? (
          <div className="px-4 py-10 text-center text-[12.5px] leading-5 text-ink-3">
            这一轮还没有执行动作。
            <div className="mt-1 text-[11.5px]">发一条会动手的任务，这里会列出它派了谁、跑了什么、产出了什么。</div>
          </div>
        ) : (
          <>
            <Section title="子智能体" icon={Bot} count={s.subagents.length} empty="本轮没有派子智能体。">
              {s.subagents.map((it) => (
                <Row key={it.id || it.tool} item={it} onNotice={onNotice} />
              ))}
            </Section>

            <Section title="后台进程" icon={Terminal} count={s.processes.length} empty="本轮没有起命令或进程。">
              {s.processes.map((it) => (
                <Row key={it.id || it.tool} item={it} onNotice={onNotice} />
              ))}
            </Section>

            <Section title="产出" icon={FileCheck2} count={s.outputs.length + files.length} empty="本轮没有写文件。">
              {files.map((f) => (
                <a
                  key={f.url || f.name}
                  href={f.url || '#'}
                  target="_blank"
                  rel="noreferrer"
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-hover"
                >
                  <CircleDot className="h-3.5 w-3.5 shrink-0 text-accent" />
                  <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink">{f.name}</span>
                  <span className="shrink-0 text-[10.5px] text-ink-3">文件</span>
                </a>
              ))}
              {s.outputs.map((it) => (
                <Row key={it.id || it.tool} item={it} onNotice={onNotice} />
              ))}
            </Section>

            <Section title="网页查询" icon={Globe} count={s.web.length} empty="本轮没有联网查询。">
              {s.web.map((it) => (
                <Row key={it.id || it.tool} item={it} onNotice={onNotice} />
              ))}
            </Section>

            <Section title="来源" icon={Link2} count={s.sources.length} empty="本轮没有引用网址。">
              {s.sources.map((url) => (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-hover"
                  title={url}
                >
                  <Link2 className="h-3.5 w-3.5 shrink-0 text-ink-3" />
                  <span className="min-w-0 flex-1 truncate text-[12px] text-ink-2">{url.replace(/^https?:\/\//, '')}</span>
                </a>
              ))}
            </Section>
          </>
        )}
      </div>
    </aside>
  );
}
