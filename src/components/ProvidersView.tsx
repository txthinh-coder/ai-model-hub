import { useState } from 'react';
import { AlertTriangle, CheckCircle2, HelpCircle, Loader2, Play, RefreshCw, XCircle } from 'lucide-react';
import { api, fmt } from '../api';
import type { ModelList, Provider } from '../types';
import ModelHelpModal from './ModelHelpModal';

interface TestResult {
  ok: boolean;
  model: string;
  latency_ms: number;
  reply: string;
  error: string | null;
}

function StatusBadge({ p }: { p: Provider }) {
  if (!p.configured) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-0.5 text-xs text-slate-400">
        <XCircle size={12} /> Chưa sẵn sàng
      </span>
    );
  }
  const st = p.quota?.state;
  if (st === 'rate_limited') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-red-500/40 bg-red-950/80 px-2.5 py-0.5 text-xs text-red-300">
        <AlertTriangle size={12} /> Chạm giới hạn (429)
      </span>
    );
  }
  if (st === 'auth_error') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-red-500/40 bg-red-950/80 px-2.5 py-0.5 text-xs text-red-300">
        <XCircle size={12} /> Lỗi key / hết tín dụng
      </span>
    );
  }
  if (st === 'overloaded') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-950/80 px-2.5 py-0.5 text-xs text-amber-300">
        <AlertTriangle size={12} /> Quá tải ({p.quota?.httpStatus || 503})
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-950/80 px-2.5 py-0.5 text-xs text-emerald-300">
      <CheckCircle2 size={12} /> Sẵn sàng
    </span>
  );
}

export default function ProvidersView({ providers, onRefresh }: { providers: Provider[]; onRefresh: () => void }) {
  const [testing, setTesting] = useState<Record<string, boolean>>({});
  const [results, setResults] = useState<Record<string, TestResult>>({});
  const [models, setModels] = useState<Record<string, ModelList>>({});
  const [loadingModels, setLoadingModels] = useState<Record<string, boolean>>({});
  const [helpProvider, setHelpProvider] = useState<string | null>(null);

  const runTest = async (id: string) => {
    setTesting((s) => ({ ...s, [id]: true }));
    try {
      const res = await api.testProvider(id);
      setResults((s) => ({ ...s, [id]: res }));
      onRefresh();
    } catch (e) {
      setResults((s) => ({ ...s, [id]: { ok: false, model: '', latency_ms: 0, reply: '', error: String((e as Error).message || e) } }));
    } finally {
      setTesting((s) => ({ ...s, [id]: false }));
    }
  };

  const fetchModels = async (id: string) => {
    setLoadingModels((s) => ({ ...s, [id]: true }));
    try {
      const ml = await api.models(id, true);
      setModels((s) => ({ ...s, [id]: ml }));
    } finally {
      setLoadingModels((s) => ({ ...s, [id]: false }));
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold">Nhà cung cấp & kiểm tra kết nối</h1>
            <p className="text-xs text-slate-400">
              Theo dõi trạng thái hoạt động, hạn mức còn lại (khi nhà cung cấp trả về) và kiểm tra kết nối từng model.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onRefresh} className="btn-ghost border border-indigo-500/30 text-xs">
              <RefreshCw size={14} /> Làm mới
            </button>
            <button onClick={() => setHelpProvider('all')} title="Hướng dẫn vai trò các Model" className="btn-primary px-2.5">
              <HelpCircle size={16} />
            </button>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {providers.map((p) => {
            const res = results[p.id];
            const ml = models[p.id];
            const q = p.quota;
            const hasRateHeaders = q?.remainingRequests != null || q?.remainingTokens != null;
            return (
              <div key={p.id} className="card space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />
                    <h2 className="font-semibold">{p.name}</h2>
                  </div>
                  <StatusBadge p={p} />
                </div>

                {/* Thống kê hôm nay & hạn mức còn lại */}
                <div className="rounded-lg border border-indigo-500/20 bg-[#060919]/75 px-3 py-2 text-xs text-slate-300 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-400">Hôm nay:</span>
                    <span>
                      <b>{fmt.n(p.today?.calls ?? 0)}</b> lượt · <b>{fmt.n(p.today?.tokens ?? 0)}</b> token
                      {(p.today?.errors ?? 0) > 0 && <span className="text-red-400"> · {p.today?.errors} lỗi</span>}
                    </span>
                  </div>
                  {hasRateHeaders && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-cyan-300">
                      <span className="text-slate-400">Hạn mức còn lại:</span>
                      <span>
                        {q?.remainingRequests != null && `${q.remainingRequests}/${q.limitRequests ?? '?'} req`}
                        {q?.remainingRequests != null && q?.remainingTokens != null && ' · '}
                        {q?.remainingTokens != null && `${fmt.n(Number(q.remainingTokens))}/${q.limitTokens ? fmt.n(Number(q.limitTokens)) : '?'} tok`}
                      </span>
                    </div>
                  )}
                  {q?.openrouter && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-violet-300">
                      <span className="text-slate-400">Tài khoản OpenRouter:</span>
                      <span>
                        {q.openrouter.isFreeTier ? 'Free tier' : 'Paid'}
                        {q.openrouter.limitRemaining != null ? ` · Còn ${q.openrouter.limitRemaining}$` : ' · Không giới hạn ngày cố định'}
                      </span>
                    </div>
                  )}
                  {q?.lastError && (
                    <div className="truncate pt-0.5 text-[11px] text-amber-300" title={q.lastError.error_message || ''}>
                      Lỗi gần nhất ({q.lastError.model}): {q.lastError.error_message}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    disabled={!p.configured || testing[p.id]}
                    onClick={() => runTest(p.id)}
                    className="btn-primary text-xs"
                  >
                    {testing[p.id] ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} Kiểm tra gọi thử
                  </button>
                  <button
                    disabled={!p.configured || loadingModels[p.id]}
                    onClick={() => fetchModels(p.id)}
                    className="btn-ghost border border-indigo-500/30 text-xs"
                  >
                    <RefreshCw size={14} className={loadingModels[p.id] ? 'animate-spin' : ''} /> Tải danh sách model
                  </button>
                  <button
                    onClick={() => setHelpProvider(p.id)}
                    title={`Hướng dẫn các model của ${p.name}`}
                    className="btn-ghost border border-cyan-500/30 px-2.5 text-cyan-300"
                  >
                    <HelpCircle size={15} />
                  </button>
                </div>

                {res && (
                  <div className={`rounded-lg border px-3 py-2 text-xs ${
                    res.ok ? 'border-emerald-900 bg-emerald-950/30 text-emerald-200' : 'border-red-900 bg-red-950/30 text-red-300'
                  }`}>
                    <div className="font-medium">
                      {res.ok ? `✔ Thành công (${fmt.ms(res.latency_ms)})` : '✖ Thất bại'} · <span className="font-mono">{res.model}</span>
                    </div>
                    <div className="mt-1 break-words opacity-90">{res.ok ? `Trả lời: "${res.reply}"` : res.error}</div>
                  </div>
                )}

                {ml && (
                  <div className="rounded-lg border border-indigo-500/20 bg-slate-950/60 p-2.5 text-xs">
                    <div className="mb-1 text-slate-400">
                      {ml.models.length} model ({ml.source === 'live' ? 'lấy trực tiếp từ API' : 'danh sách mặc định'})
                      {ml.error && <span className="text-amber-400"> · {ml.error}</span>}
                    </div>
                    <div className="max-h-28 overflow-y-auto font-mono text-[11px] leading-relaxed text-slate-300">
                      {ml.models.join(', ')}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {helpProvider !== null && (
        <ModelHelpModal open onClose={() => setHelpProvider(null)} initialProvider={helpProvider} />
      )}
    </div>
  );
}
