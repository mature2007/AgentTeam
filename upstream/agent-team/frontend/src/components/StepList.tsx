import { ChevronRight, Check, X, Loader2, Wrench, PenLine } from 'lucide-react';
import { useState } from 'react';
import type { StepEvent } from '@/lib/types';

function ToolStep({ step }: { step: StepEvent }) {
  const running = step.kind === 'tool_start' && step.ok === undefined;
  const failed = step.ok === false;
  return (
    <div className="flex items-start gap-2 py-1 text-[12.5px]">
      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
        {running ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
        ) : failed ? (
          <X className="h-3.5 w-3.5 text-danger" />
        ) : (
          <Check className="h-3.5 w-3.5 text-ok" />
        )}
      </span>
      <div className="min-w-0">
        <span className="font-mono text-[12px] text-ink-2">{step.text || step.summary || '工具调用'}</span>
        {step.summary && step.summary !== step.text ? <span className="ml-2 text-ink-3">{step.summary}</span> : null}
        {typeof step.ms === 'number' ? <span className="ml-2 text-ink-3">{Math.round(step.ms)}ms</span> : null}
      </div>
    </div>
  );
}

export function StepList({ steps, running }: { steps: StepEvent[]; running: boolean }) {
  const [open, setOpen] = useState(false);
  if (!steps.length) return null;
  const toolCount = steps.filter((s) => s.kind === 'tool_start').length;
  const expanded = running || open;
  return (
    <div className="my-1.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="group flex items-center gap-1.5 rounded-md py-1 text-[12px] text-ink-3 hover:text-ink-2"
      >
        <ChevronRight className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-90' : ''}`} />
        <span>
          {running ? '正在执行' : '过程'}
          {toolCount ? ` · ${toolCount} 次工具调用` : ` · ${steps.length} 步`}
        </span>
        {running ? (
          <span className="ml-1 inline-flex gap-0.5">
            <i className="thinking-dot h-1 w-1 rounded-full bg-ink-3" />
            <i className="thinking-dot h-1 w-1 rounded-full bg-ink-3" />
            <i className="thinking-dot h-1 w-1 rounded-full bg-ink-3" />
          </span>
        ) : null}
      </button>
      {expanded ? (
        <div className="ml-1 mt-1 max-h-[300px] overflow-y-auto border-l border-line pl-3">
          {steps.map((step, i) => {
            if (step.kind === 'thinking') {
              return (
                <div key={i} className="whitespace-pre-wrap py-1 text-[12.5px] leading-5 text-ink-3">
                  {step.text}
                </div>
              );
            }
            if (step.kind === 'tool_start') return <ToolStep key={step.id || i} step={step} />;
            if (step.kind === 'note') {
              return (
                <div key={i} className="flex items-start gap-2 py-1 text-[12.5px] text-ink-2">
                  <PenLine className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-3" />
                  <span>{step.text}</span>
                </div>
              );
            }
            return (
              <div key={i} className="flex items-start gap-2 py-1 text-[12.5px] text-ink-2">
                <Wrench className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-3" />
                <span>{step.text || step.summary || step.kind}</span>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
