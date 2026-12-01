import { memo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Brain, ChevronDown, ChevronRight } from 'lucide-react';

/** Tách khối <think>...</think> mà một số model (DeepSeek-R1, Qwen...) nhúng trong nội dung */
export function splitThink(content: string): { think: string; answer: string } {
  const m = content.match(/^\s*<think>([\s\S]*?)(<\/think>|$)/);
  if (!m) return { think: '', answer: content };
  return { think: m[1].trim(), answer: content.slice(m[0].length).trimStart() };
}

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
    </div>
  );
});

export function ThinkBlock({ text, streaming }: { text: string; streaming?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!text) return null;
  return (
    <div className="mb-2 rounded-lg border border-slate-800 bg-slate-950/60">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-1.5 px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200">
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        <Brain size={14} /> {streaming ? 'Đang suy luận…' : 'Quá trình suy luận'} ({text.length.toLocaleString('vi-VN')} ký tự)
      </button>
      {open && <div className="whitespace-pre-wrap border-t border-slate-800 px-3 py-2 text-xs leading-relaxed text-slate-400">{text}</div>}
    </div>
  );
}
