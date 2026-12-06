import { useMessagePartText } from '@assistant-ui/react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/** Claude Clone 原文的 MarkdownText：从当前消息 part 取文本渲染。 */
export function MarkdownText() {
  const part = useMessagePartText();
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        p: ({ children }) => <p className="my-1.5 first:mt-0 last:mb-0">{children}</p>,
        h1: ({ children }) => <h1 className="text-[21px] leading-8 mt-4 mb-2">{children}</h1>,
        h2: ({ children }) => <h2 className="text-[19px] leading-7 mt-3.5 mb-2">{children}</h2>,
        h3: ({ children }) => <h3 className="text-[16px] font-semibold mt-3 mb-1.5">{children}</h3>,
        ul: ({ children }) => <ul className="my-1.5 pl-5 list-disc space-y-0.5">{children}</ul>,
        ol: ({ children }) => <ol className="my-1.5 pl-5 list-decimal space-y-0.5">{children}</ol>,
        blockquote: ({ children }) => (
          <blockquote className="my-2 border-l-2 border-line pl-3 text-ink-2">{children}</blockquote>
        ),
        code: ({ className: cls, children, ...props }) => {
          const inline = !cls;
          return inline ? (
            <code className="rounded bg-active px-1.5 py-0.5 text-[12.5px] font-mono" {...props}>
              {children}
            </code>
          ) : (
            <code className={cls} {...props}>
              {children}
            </code>
          );
        },
        pre: ({ children }) => (
          <pre className="my-2 overflow-x-auto rounded-lg bg-active p-3 text-[12.5px] leading-6 font-mono">{children}</pre>
        ),
        a: ({ href, children }) => (
          <a href={href} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">
            {children}
          </a>
        ),
        table: ({ children }) => (
          <div className="my-2 overflow-x-auto">
            <table className="border-collapse text-[13px]">{children}</table>
          </div>
        ),
        th: ({ children }) => (
          <th className="border border-line bg-active px-2 py-1 text-left font-medium">{children}</th>
        ),
        td: ({ children }) => <td className="border border-line px-2 py-1">{children}</td>,
        hr: () => <hr className="my-3 border-line" />,
      }}
    >
      {part.text}
    </ReactMarkdown>
  );
}
