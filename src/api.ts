import type { Attachment, Conversation, Filters, LogRow, Message, ModelList, Provider, Stats } from './types';

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  if (!r.ok) {
    let msg = `HTTP ${r.status}`;
    try { msg = (await r.json()).error || msg; } catch { /* ignore */ }
    throw new Error(msg);
  }
  return r.json();
}

export const qs = (f: Record<string, unknown>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const api = {
  providers: () => json<Provider[]>('/api/providers'),
  models: (id: string, refresh = false) => json<ModelList>(`/api/providers/${id}/models${refresh ? '?refresh=1' : ''}`),
  testProvider: (id: string, model?: string) =>
    json<{ ok: boolean; model: string; latency_ms: number; reply: string; error: string | null }>(`/api/providers/${id}/test`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model }),
    }),
  conversations: () => json<Conversation[]>('/api/conversations'),
  conversation: (id: string) => json<Conversation & { messages: Message[] }>(`/api/conversations/${id}`),
  renameConversation: (id: string, title: string) =>
    json(`/api/conversations/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title }) }),
  deleteConversation: (id: string) => json(`/api/conversations/${id}`, { method: 'DELETE' }),
  stats: (f: Filters) => json<Stats>(`/api/stats${qs({ ...f })}`),
  logs: (f: Filters & { limit?: number; offset?: number }) => json<{ total: number; rows: LogRow[] }>(`/api/logs${qs({ ...f })}`),
  clearLogs: () => json('/api/logs?confirm=yes', { method: 'DELETE' }),
  uploadAttachments: async (files: File[]): Promise<Attachment[]> => {
    const fd = new FormData();
    for (const f of files) fd.append('files', f);
    const d = await json<{ files: Attachment[] }>('/api/attachments', { method: 'POST', body: fd });
    return d.files;
  },
};

export interface ChatHandlers {
  onMeta?: (d: { conversationId: string }) => void;
  onDelta?: (text: string) => void;
  onReasoning?: (text: string) => void;
  onError?: (msg: string) => void;
  onDone?: (d: Record<string, unknown>) => void;
}

/** Gửi tin nhắn, đọc SSE stream từ server */
export async function streamChat(
  body: { conversationId?: string | null; provider: string; model: string; message: string; temperature?: number; systemPrompt?: string; attachments?: Attachment[] },
  h: ChatHandlers,
  signal?: AbortSignal,
) {
  const r = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!r.ok || !r.body) {
    let msg = `HTTP ${r.status}`;
    try { msg = (await r.json()).error || msg; } catch { /* ignore */ }
    h.onError?.(msg);
    return;
  }
  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split('\n\n');
    buf = parts.pop() ?? '';
    for (const part of parts) {
      let event = 'message';
      let data = '';
      for (const line of part.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data += line.slice(5).trim();
      }
      if (!data) continue;
      const d = JSON.parse(data);
      if (event === 'meta') h.onMeta?.(d);
      else if (event === 'delta') h.onDelta?.(d.content);
      else if (event === 'reasoning') h.onReasoning?.(d.content);
      else if (event === 'error') h.onError?.(d.message);
      else if (event === 'done') h.onDone?.(d);
    }
  }
}

export const fmt = {
  n: (v: number | null | undefined) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('vi-VN')),
  ms: (v: number | null | undefined) => (v === null || v === undefined ? '—' : v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${Math.round(v)} ms`),
  pct: (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${v}%`),
  time: (iso: string) => new Date(iso).toLocaleString('vi-VN'),
};
