import { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText, RefreshCw, Search, Trash2 } from 'lucide-react';
import { api, fmt, qs } from '../api';
import type { Filters, LogRow, Provider } from '../types';
import { FilterBar, PRESETS } from './DashboardView';

const PAGE_SIZE = 50;

export default function LogsView({ providers }: { providers: Provider[] }) {
  const [preset, setPreset] = useState('7d');
  const [filters, setFilters] = useState<Filters>(() => PRESETS[1].range());
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<LogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const load = () => {
    setLoading(true);
    api.logs({ ...filters, search: search.trim() || undefined, limit: PAGE_SIZE, offset: page * PAGE_SIZE })
      .then((d) => { setRows(d.rows); setTotal(d.total); })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => { setPage(0); }, [filters, search]);
  useEffect(load, [filters, search, page]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearAll = async () => {
    if (!confirm('Xóa toàn bộ nhật ký sử dụng trong SQLite? Thao tác không thể hoàn tác.')) return;
    await api.clearLogs();
    load();
  };

  const pName = (id: string) => providers.find((p) => p.id === id)?.name || id;
  const exportQs = qs({ ...filters, search: search.trim() || undefined });
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold">Nhật ký cuộc gọi API</h1>
            <p className="text-xs text-slate-500">Tổng {fmt.n(total)} bản ghi khớp bộ lọc</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={load} className="btn-ghost"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Làm mới</button>
            <a href={`/api/export.csv${exportQs}`} className="btn-ghost border border-slate-700"><FileText size={15} /> CSV</a>
            <a href={`/api/export.xlsx${exportQs}`} className="btn-primary"><FileSpreadsheet size={15} /> Excel</a>
            <button onClick={clearAll} className="btn-ghost text-red-400 hover:bg-red-950/40"><Trash2 size={15} /> Xóa hết</button>
          </div>
        </div>

        <FilterBar
          providers={providers}
          filters={filters}
          setFilters={setFilters}
          preset={preset}
          setPreset={setPreset}
          extra={
            <>
              <select value={filters.status || ''} onChange={(e) => setFilters({ ...filters, status: e.target.value || undefined })} className="input py-1 text-xs">
                <option value="">Mọi trạng thái</option>
                <option value="success">Thành công</option>
                <option value="error">Lỗi</option>
                <option value="aborted">Đã dừng</option>
              </select>
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-2 text-slate-500" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm model, prompt, lỗi…"
                  className="input py-1 pl-7 text-xs"
                />
              </div>
            </>
          }
        />

        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-900 text-slate-400">
                <tr>
                  {['Thời điểm', 'Nhà cung cấp', 'Model', 'Trạng thái', 'Token (vào/ra)', 'Độ trễ', 'TTFT', 'Tok/s', 'Prompt / Lỗi'].map((h) => (
                    <th key={h} className="whitespace-nowrap px-3 py-2.5 text-left font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><td colSpan={9} className="px-4 py-8 text-center text-slate-500">Không có bản ghi nào</td></tr>
                ) : rows.map((r) => (
                  <tr key={r.id} className="border-t border-slate-800/70 hover:bg-slate-900/50">
                    <td className="whitespace-nowrap px-3 py-2 text-slate-400">{fmt.time(r.created_at)}</td>
                    <td className="whitespace-nowrap px-3 py-2">{pName(r.provider)}</td>
                    <td className="px-3 py-2 font-mono text-[11px]">{r.model}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <span className={`rounded px-1.5 py-0.5 font-medium ${
                        r.status === 'success' ? 'bg-emerald-950 text-emerald-300' :
                        r.status === 'aborted' ? 'bg-amber-950 text-amber-300' : 'bg-red-950 text-red-300'
                      }`}>{r.status}</span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {fmt.n(r.prompt_tokens)} / {fmt.n(r.completion_tokens)}
                      {r.tokens_estimated ? <span className="ml-1 text-slate-500" title="Ước lượng">~</span> : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">{fmt.ms(r.latency_ms)}</td>
                    <td className="whitespace-nowrap px-3 py-2">{fmt.ms(r.ttft_ms)}</td>
                    <td className="whitespace-nowrap px-3 py-2">{r.tokens_per_sec ?? '—'}</td>
                    <td className="max-w-md truncate px-3 py-2 text-slate-400" title={r.error_message || r.prompt_preview || ''}>
                      {r.error_message ? <span className="text-red-300">{r.error_message}</span> : r.prompt_preview}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-800 px-4 py-2 text-xs text-slate-400">
              <span>Trang {page + 1} / {totalPages}</span>
              <div className="flex gap-2">
                <button disabled={page === 0} onClick={() => setPage((p) => p - 1)} className="btn-ghost py-1 text-xs">Trước</button>
                <button disabled={page + 1 >= totalPages} onClick={() => setPage((p) => p + 1)} className="btn-ghost py-1 text-xs">Sau</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
