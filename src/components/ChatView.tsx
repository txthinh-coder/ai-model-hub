import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy, Check, FileText, HelpCircle, Loader2, Menu, MessageSquarePlus, Paperclip, Pencil, RefreshCw, SendHorizonal, Settings2, Square, Trash2, X,
} from 'lucide-react';
import { api, fmt, streamChat } from '../api';
import type { Attachment, Conversation, Message, ModelList, Provider } from '../types';
import { Markdown, ThinkBlock, splitThink } from './Markdown';
import ModelHelpModal from './ModelHelpModal';

const LS = {
  provider: 'hub.provider',
  model: 'hub.model',
  temp: 'hub.temperature',
  sys: 'hub.systemPrompt',
};

const MAX_FILE_MB = 17;
const ACCEPT_FILES = '.png,.pjp,.jfif,.jpe,.pjpeg,.jpeg,.jpg,.webp,.gif,.pdf,.pptx,.xlsx,.wav,.mp3,.m4a,.ogg,.flac,.webm,.mp4,.txt,.md,.csv,.json,.xml,.html,.py,.js,.ts,.sql,.log';
const fmtSize = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export default function ChatView({ providers, onBusyChange }: { providers: Provider[]; onBusyChange?: (busy: boolean) => void }) {
  const ready = useMemo(() => providers.filter((p) => p.configured), [providers]);
  const [provider, setProvider] = useState<string>(() => localStorage.getItem(LS.provider) || '');
  const [model, setModel] = useState<string>(() => localStorage.getItem(LS.model) || '');
  const [modelList, setModelList] = useState<ModelList | null>(null);
  const [loadingModels, setLoadingModels] = useState(false);
  const [temperature, setTemperature] = useState<number>(() => Number(localStorage.getItem(LS.temp) ?? 0.7));
  const [systemPrompt, setSystemPrompt] = useState<string>(() => localStorage.getItem(LS.sys) || '');
  const [showSettings, setShowSettings] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showSidebar, setShowSidebar] = useState(false);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [convId, setConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [attachErr, setAttachErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);

  const refreshConversations = () => api.conversations().then(setConversations).catch(() => {});
  useEffect(() => { refreshConversations(); }, []);

  // Chọn provider mặc định
  useEffect(() => {
    if (!ready.length) return;
    if (!ready.find((p) => p.id === provider)) setProvider(ready[0].id);
  }, [ready, provider]);

  // Tải danh sách model khi đổi provider
  const loadModels = (refresh = false) => {
    if (!provider) return;
    setLoadingModels(true);
    api.models(provider, refresh)
      .then((ml) => {
        setModelList(ml);
        setModel((cur) => {
          if (ml.models.includes(cur)) return cur;
          const p = providers.find((x) => x.id === provider);
          return p?.defaultModels.find((m) => ml.models.includes(m)) || ml.models[0] || '';
        });
      })
      .catch(() => setModelList(null))
      .finally(() => setLoadingModels(false));
  };
  useEffect(() => { loadModels(); /* eslint-disable-next-line */ }, [provider]);

  useEffect(() => { if (provider) localStorage.setItem(LS.provider, provider); }, [provider]);
  useEffect(() => { if (model) localStorage.setItem(LS.model, model); }, [model]);
  useEffect(() => localStorage.setItem(LS.temp, String(temperature)), [temperature]);
  useEffect(() => localStorage.setItem(LS.sys, systemPrompt), [systemPrompt]);

  // Tự cuộn xuống khi có nội dung mới (nếu người dùng đang ở cuối)
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const openConversation = async (id: string) => {
    if (busy) return;
    const c = await api.conversation(id);
    setConvId(id);
    setMessages(c.messages);
    setShowSidebar(false);
    stickRef.current = true;
  };

  const newChat = () => {
    if (busy) return;
    setConvId(null);
    setMessages([]);
    setShowSidebar(false);
  };

  const removeConversation = async (id: string) => {
    if (!confirm('Xóa hội thoại này? (Nhật ký thống kê vẫn được giữ lại)')) return;
    await api.deleteConversation(id);
    if (id === convId) newChat();
    refreshConversations();
  };

  const renameConversation = async (c: Conversation) => {
    const title = prompt('Đổi tên hội thoại', c.title);
    if (!title?.trim()) return;
    await api.renameConversation(c.id, title.trim());
    refreshConversations();
  };

  const updateLast = (fn: (m: Message) => Message) =>
    setMessages((prev) => {
      const next = [...prev];
      next[next.length - 1] = fn(next[next.length - 1]);
      return next;
    });

  const handleFiles = async (fileList: FileList | File[]) => {
    const picked = Array.from(fileList);
    if (!picked.length) return;
    setAttachErr(null);
    const over = picked.find((f) => f.size > MAX_FILE_MB * 1024 * 1024);
    if (over) {
      setAttachErr(`"${over.name}" (${fmtSize(over.size)}) vượt quá giới hạn ${MAX_FILE_MB} MB.`);
      return;
    }
    setUploading(true);
    try {
      const parsed = await api.uploadAttachments(picked);
      setAttachments((prev) => [...prev, ...parsed].slice(0, 5));
    } catch (e) {
      setAttachErr(String((e as Error).message || e));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const send = async () => {
    const text = input.trim();
    if ((!text && !attachments.length) || busy || uploading || !provider || !model) return;
    const sentAttachments = attachments;
    setInput('');
    setAttachments([]);
    setAttachErr(null);
    setBusy(true);
    stickRef.current = true;
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: text || `(Đính kèm ${sentAttachments.length} tệp)`, attachments: sentAttachments },
      { role: 'assistant', content: '', reasoning: '', provider, model, streaming: true },
    ]);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      await streamChat(
        {
          conversationId: convId, provider, model, message: text, temperature,
          systemPrompt: systemPrompt.trim() || undefined,
          attachments: sentAttachments.length ? sentAttachments : undefined,
        },
        {
          onMeta: (d) => setConvId(d.conversationId),
          onDelta: (t) => updateLast((m) => ({ ...m, content: m.content + t })),
          onReasoning: (t) => updateLast((m) => ({ ...m, reasoning: (m.reasoning || '') + t })),
          onError: (msg) => updateLast((m) => ({ ...m, error: msg })),
          onDone: (d) => updateLast((m) => ({ ...m, ...(d as Partial<Message>), streaming: false })),
        },
        ctrl.signal,
      );
    } catch (e) {
      if (!ctrl.signal.aborted) updateLast((m) => ({ ...m, error: String((e as Error).message || e) }));
      else updateLast((m) => ({ ...m, status: 'aborted' }));
    } finally {
      updateLast((m) => ({ ...m, streaming: false }));
      setBusy(false);
      abortRef.current = null;
      refreshConversations();
    }
  };

  const stop = () => abortRef.current?.abort();
  const providerOf = (id?: string | null) => providers.find((p) => p.id === id);

  return (
    <div className="flex h-full">
      {/* Sidebar hội thoại */}
      <aside
        className={`${showSidebar ? 'fixed inset-0 z-30 flex' : 'hidden'} w-full flex-col border-r border-indigo-500/20 bg-[#050817]/85 backdrop-blur-md lg:static lg:flex lg:w-64`}
      >
        <div className="flex items-center gap-2 p-3">
          <button onClick={newChat} disabled={busy} className="btn-primary flex-1 justify-center">
            <MessageSquarePlus size={16} /> Chat mới
          </button>
          <button onClick={() => setShowSidebar(false)} className="btn-ghost lg:hidden"><X size={18} /></button>
        </div>
        {busy && (
          <div className="mx-3 mb-2 rounded-lg border border-cyan-500/30 bg-cyan-950/30 px-2.5 py-1.5 text-[11px] text-cyan-300">
            AI đang xử lý — chờ xong để chuyển hội thoại
          </div>
        )}
        <div className={`flex-1 overflow-y-auto px-2 pb-3 ${busy ? 'pointer-events-none opacity-50' : ''}`}>
          {conversations.length === 0 && <p className="px-2 py-4 text-center text-xs text-slate-600">Chưa có hội thoại</p>}
          {conversations.map((c) => (
            <div
              key={c.id}
              onClick={() => openConversation(c.id)}
              className={`group mb-0.5 cursor-pointer rounded-lg px-3 py-2 ${c.id === convId ? 'bg-slate-800' : 'hover:bg-slate-900'}`}
            >
              <div className="flex items-center gap-1">
                <span className="flex-1 truncate text-sm text-slate-200">{c.title}</span>
                <button onClick={(e) => { e.stopPropagation(); renameConversation(c); }} className="hidden text-slate-500 hover:text-slate-200 group-hover:block"><Pencil size={13} /></button>
                <button onClick={(e) => { e.stopPropagation(); removeConversation(c.id); }} className="hidden text-slate-500 hover:text-red-400 group-hover:block"><Trash2 size={13} /></button>
              </div>
              <div className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-500">
                <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: providerOf(c.provider)?.color }} />
                {c.model}
              </div>
            </div>
          ))}
        </div>
      </aside>

      {/* Khu vực chat */}
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-3 py-2">
          <button onClick={() => setShowSidebar(true)} className="btn-ghost lg:hidden"><Menu size={18} /></button>
          <select value={provider} onChange={(e) => setProvider(e.target.value)} className="input max-w-[11rem]">
            {ready.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <select value={model} onChange={(e) => setModel(e.target.value)} className="input min-w-0 max-w-[22rem] flex-1">
            {(modelList?.models || []).map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <button title="Tải lại danh sách model" onClick={() => loadModels(true)} className="btn-ghost">
            <RefreshCw size={16} className={loadingModels ? 'animate-spin' : ''} />
          </button>
          <span className="hidden text-[11px] text-slate-500 md:inline">
            {modelList ? `${modelList.models.length} model${modelList.source === 'default' ? ' (mặc định)' : ''}` : ''}
          </span>
          <button onClick={() => setShowHelp(true)} title="Hướng dẫn vai trò các Model" className="btn-ghost ml-auto px-2 text-cyan-300">
            <HelpCircle size={17} />
          </button>
          <button onClick={() => setShowSettings((s) => !s)} className={`btn-ghost ${showSettings ? 'bg-slate-800' : ''}`}>
            <Settings2 size={16} /> <span className="hidden sm:inline">Tùy chỉnh</span>
          </button>
        </header>

        {showSettings && (
          <div className="grid gap-3 border-b border-slate-800 bg-slate-900/50 px-4 py-3 md:grid-cols-[220px_1fr]">
            <label className="text-xs text-slate-400">
              Temperature: <b className="text-slate-200">{temperature.toFixed(1)}</b>
              <input type="range" min={0} max={2} step={0.1} value={temperature} onChange={(e) => setTemperature(Number(e.target.value))} className="mt-2 w-full accent-indigo-500" />
            </label>
            <label className="text-xs text-slate-400">
              System prompt bổ sung (tùy chọn)
              <textarea value={systemPrompt} onChange={(e) => setSystemPrompt(e.target.value)} rows={2} placeholder="VD: Bạn là chuyên gia phân tích dữ liệu, trả lời ngắn gọn…" className="input mt-1 w-full resize-y" />
            </label>
          </div>
        )}

        <div
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
          className="flex-1 overflow-y-auto"
        >
          {messages.length === 0 ? (
            <EmptyState ready={ready.length} />
          ) : (
            <div className="mx-auto max-w-3xl space-y-5 px-4 py-6">
              {messages.map((m, i) => <Bubble key={m.id ?? `t${i}`} m={m} color={providerOf(m.provider)?.color} />)}
            </div>
          )}
        </div>

        <div
          className="border-t border-slate-800 p-3"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files); }}
        >
          <div className="mx-auto max-w-3xl space-y-2">
            {attachErr && (
              <div className="flex items-center justify-between rounded-lg border border-red-900 bg-red-950/40 px-3 py-1.5 text-xs text-red-300">
                <span>⚠ {attachErr}</span>
                <button onClick={() => setAttachErr(null)} className="hover:text-white"><X size={13} /></button>
              </div>
            )}
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {attachments.map((a, idx) => (
                  <div key={idx} className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs">
                    {a.kind === 'image' && a.dataUrl ? (
                      <img src={a.dataUrl} alt={a.name} className="h-8 w-8 rounded object-cover" />
                    ) : (
                      <FileText size={16} className="shrink-0 text-indigo-400" />
                    )}
                    <div className="max-w-[180px]">
                      <div className="truncate font-medium text-slate-200">{a.name}</div>
                      <div className="text-[10px] text-slate-500">
                        {fmtSize(a.size)}{a.pages ? ` · ${a.pages} trang` : ''}{a.truncated ? ' · đã cắt bớt' : ''}
                      </div>
                    </div>
                    <button onClick={() => setAttachments((p) => p.filter((_, i) => i !== idx))} className="text-slate-500 hover:text-red-400">
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ACCEPT_FILES}
                onChange={(e) => e.target.files && handleFiles(e.target.files)}
                className="hidden"
              />
              <button
                type="button"
                title={`Đính kèm ảnh, PDF, PPTX, Excel, Audio/Video (.wav/.mp4), văn bản (tối đa ${MAX_FILE_MB} MB)`}
                disabled={!ready.length || busy || uploading}
                onClick={() => fileInputRef.current?.click()}
                className="btn-ghost h-11 border border-slate-700 px-3"
              >
                {uploading ? <Loader2 size={16} className="animate-spin" /> : <Paperclip size={16} />}
              </button>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onPaste={(e) => {
                  const imgs = Array.from(e.clipboardData.files || []);
                  if (imgs.length) { e.preventDefault(); handleFiles(imgs); }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
                }}
                rows={Math.min(8, Math.max(1, input.split('\n').length))}
                placeholder={ready.length ? 'Nhập tin nhắn…' : 'Chưa có nhà cung cấp nào sẵn sàng'}
                className="input flex-1 resize-none py-2.5 text-[15px]"
                disabled={!ready.length}
              />
              {busy ? (
                <button onClick={stop} className="btn h-11 bg-red-600 text-white hover:bg-red-500"><Square size={16} /> Dừng</button>
              ) : (
                <button onClick={send} disabled={(!input.trim() && !attachments.length) || !model || uploading} className="btn-primary h-11"><SendHorizonal size={16} /> Gửi</button>
              )}
            </div>
          </div>
        </div>
      </section>
      {showHelp && <ModelHelpModal open onClose={() => setShowHelp(false)} initialProvider={provider || 'all'} />}
    </div>
  );
}

function EmptyState({ ready }: { ready: number }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
      <div className="mb-3 text-5xl">🧠</div>
      <h2 className="text-xl font-semibold">AI Model Hub</h2>
      <p className="mt-1 max-w-md text-sm text-slate-400">
        Chọn nhà cung cấp và model ở thanh trên rồi bắt đầu trò chuyện. Mỗi lượt gọi đều được ghi lại token, độ trễ, lỗi để tổng hợp trên Dashboard.
      </p>
      <p className="mt-3 text-xs text-slate-500">{ready} nhà cung cấp đang sẵn sàng · Có thể đổi model giữa chừng trong cùng một hội thoại</p>
    </div>
  );
}

function Bubble({ m, color }: { m: Message; color?: string }) {
  const [copied, setCopied] = useState(false);
  if (m.role === 'user') {
    return (
      <div className="flex flex-col items-end gap-1.5">
        {m.attachments && m.attachments.length > 0 && (
          <div className="flex max-w-[85%] flex-wrap justify-end gap-1.5">
            {m.attachments.map((a, idx) =>
              a.kind === 'image' && a.dataUrl ? (
                <img key={idx} src={a.dataUrl} alt={a.name} className="max-h-40 rounded-lg border border-slate-700 object-contain" />
              ) : (
                <span key={idx} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300">
                  <FileText size={13} className="text-indigo-400" /> {a.name}
                </span>
              ),
            )}
          </div>
        )}
        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm border border-cyan-400/30 bg-gradient-to-br from-cyan-600/85 via-indigo-600/90 to-violet-600/90 px-4 py-2.5 text-[15px] text-white shadow-[0_0_18px_rgba(56,189,248,0.2)]">{m.content}</div>
      </div>
    );
  }
  const { think, answer } = splitThink(m.content);
  const reasoning = [m.reasoning, think].filter(Boolean).join('\n');
  const copy = () => {
    navigator.clipboard.writeText(answer);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div>
      <div className="mb-1 flex items-center gap-1.5 text-xs text-slate-400">
        <span className="inline-block h-2 w-2 rounded-full" style={{ background: color || '#64748b' }} />
        <span className="font-medium text-slate-300">{m.model}</span>
      </div>
      <ThinkBlock text={reasoning} streaming={m.streaming && !answer} />
      {answer ? <Markdown text={answer} /> : m.streaming && !reasoning ? <Loader2 size={18} className="animate-spin text-slate-500" /> : null}
      {m.error && <div className="mt-2 rounded-lg border border-red-900 bg-red-950/40 px-3 py-2 text-sm text-red-300">⚠ {m.error}</div>}
      {m.status === 'aborted' && <div className="mt-1 text-xs text-amber-400">Đã dừng</div>}
      {!m.streaming && (m.latency_ms || answer) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
          {m.latency_ms != null && <span>⏱ {fmt.ms(m.latency_ms)}</span>}
          {m.ttft_ms != null && <span>TTFT {fmt.ms(m.ttft_ms)}</span>}
          {m.prompt_tokens != null && <span>↑ {fmt.n(m.prompt_tokens)} · ↓ {fmt.n(m.completion_tokens)} token{m.tokens_estimated ? ' (ước lượng)' : ''}</span>}
          {m.tokens_per_sec != null && <span>{m.tokens_per_sec} tok/s</span>}
          {answer && (
            <button onClick={copy} className="flex items-center gap-1 hover:text-slate-200">
              {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? 'Đã chép' : 'Chép'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
