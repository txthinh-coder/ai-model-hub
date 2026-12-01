import { useEffect, useMemo, useState } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Activity, AlertTriangle, Clock, Cpu, FileSpreadsheet, FileText, Gauge, Hash, Printer, RefreshCw, Zap } from 'lucide-react';
import { api, fmt, qs } from '../api';
import type { Filters, Provider, Stats } from '../types';

const dayStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return dayStr(d); };

export const PRESETS: { id: string; label: string; range: () => Pick<Filters, 'from' | 'to'> }[] = [
  { id: 'today', label: 'Hôm nay', range: () => ({ from: daysAgo(0), to: daysAgo(0) }) },
  { id: '7d', label: '7 ngày', range: () => ({ from: daysAgo(6), to: daysAgo(0) }) },
  { id: '30d', label: '30 ngày', range: () => ({ from: daysAgo(29), to: daysAgo(0) }) },
  { id: 'all', label: 'Tất cả', range: () => ({ from: undefined, to: undefined }) },
];

const TT = { contentStyle: { background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12 }, labelStyle: { color: '#e2e8f0' } };
const AX = { stroke: '#64748b', fontSize: 11 };

export function FilterBar({ providers, filters, setFilters, preset, setPreset, extra }: {
  providers: Provider[]; filters: Filters; setFilters: (f: Filters) => void; preset: string; setPreset: (p: string) => void; extra?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex rounded-lg border border-slate-700 p-0.5">
        {PRESETS.map((p) => (
          <button key={p.id} onClick={() => { setPreset(p.id); setFilters({ ...filters, ...p.range() }); }}
            className={`rounded-md px-2.5 py-1 text-xs ${preset === p.id ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}>
            {p.label}
          </button>
        ))}
      </div>
      <input type="date" value={filters.from || ''} onChange={(e) => { setPreset('custom'); setFilters({ ...filters, from: e.target.value || undefined }); }} className="input py-1 text-xs" />
      <span className="text-slate-500">→</span>
      <input type="date" value={filters.to || ''} onChange={(e) => { setPreset('custom'); setFilters({ ...filters, to: e.target.value || undefined }); }} className="input py-1 text-xs" />
      <select value={filters.provider || ''} onChange={(e) => setFilters({ ...filters, provider: e.target.value || undefined, model: undefined })} className="input py-1 text-xs">
        <option value="">Tất cả nhà cung cấp</option>
        {providers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      {extra}
    </div>
  );
}

function Kpi({ icon: Icon, label, value, sub, tone = 'text-indigo-300' }: { icon: typeof Hash; label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="card p-4">
      <div className="flex items-center gap-2 text-xs text-slate-400"><Icon size={14} className={tone} /> {label}</div>
      <div className="mt-1.5 text-2xl font-bold tracking-tight">{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-slate-500">{sub}</div>}
    </div>
  );
}

function ChartCard({ title, children, className = '' }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`card p-4 ${className}`}>
      <h3 className="mb-3 text-sm font-semibold text-slate-300">{title}</h3>
      <div className="h-64">{children}</div>
    </div>
  );
}

const shortModel = (m: string) => (m.length > 28 ? `${m.slice(0, 26)}…` : m.replace(/^@cf\//, ''));

export default function DashboardView({ providers }: { providers: Provider[] }) {
  const [preset, setPreset] = useState('7d');
  const [filters, setFilters] = useState<Filters>(() => PRESETS[1].range());
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    api.stats(filters).then((s) => { setStats(s); setError(null); }).catch((e) => setError(String(e.message || e))).finally(() => setLoading(false));
  };
  useEffect(load, [filters]); // eslint-disable-line react-hooks/exhaustive-deps

  const dailyStack = useMemo(() => {
    if (!stats) return [];
    const ids = [...new Set(stats.dailyByProvider.map((r) => r.provider))];
    return stats.daily.map((d) => {
      const row: Record<string, number | string> = { day: d.day.slice(5) };
      for (const id of ids) row[id] = stats.dailyByProvider.find((r) => r.day === d.day && r.provider === id)?.calls || 0;
      return row;
    });
  }, [stats]);
  const dailyProviders = useMemo(() => [...new Set(stats?.dailyByProvider.map((r) => r.provider) || [])], [stats]);
  const pColor = (id: string) => providers.find((p) => p.id === id)?.color || '#64748b';
  const pName = (id: string) => providers.find((p) => p.id === id)?.name || id;

  const t = stats?.totals;
  const topModels = (stats?.byModel || []).slice(0, 10).map((m) => ({ ...m, label: shortModel(m.model) }));
  const latencyModels = [...topModels].filter((m) => m.avg_latency_ms).sort((a, b) => (a.avg_latency_ms || 0) - (b.avg_latency_ms || 0));
  const exportQs = qs({ ...filters });

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6 print:p-0">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold">Dashboard thống kê sử dụng</h1>
            <p className="text-xs text-slate-500">
              {t?.first_at ? `Dữ liệu từ ${fmt.time(t.first_at)} đến ${fmt.time(t.last_at!)}` : 'Chưa có dữ liệu trong khoảng này'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 print:hidden">
            <button onClick={load} className="btn-ghost"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Làm mới</button>
            <a href={`/api/export.csv${exportQs}`} className="btn-ghost border border-slate-700"><FileText size={15} /> CSV</a>
            <a href={`/api/export.xlsx${exportQs}`} className="btn-primary"><FileSpreadsheet size={15} /> Xuất Excel báo cáo</a>
            <button onClick={() => window.print()} className="btn-ghost border border-slate-700"><Printer size={15} /> In / PDF</button>
          </div>
        </div>

        <div className="print:hidden">
          <FilterBar providers={providers} filters={filters} setFilters={setFilters} preset={preset} setPreset={setPreset} />
        </div>

        {error && <div className="rounded-lg border border-red-800 bg-red-950/50 p-3 text-sm text-red-300">{error}</div>}

        {t && (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
              <Kpi icon={Activity} label="Tổng lượt gọi" value={fmt.n(t.calls)} sub={`${t.active_days} ngày hoạt động`} />
              <Kpi icon={Zap} label="Thành công" value={fmt.n(t.success)} sub={`${t.aborted} lượt bị dừng`} tone="text-emerald-400" />
              <Kpi icon={AlertTriangle} label="Tỉ lệ lỗi" value={fmt.pct(t.error_rate)} sub={`${fmt.n(t.errors)} lượt lỗi`} tone="text-red-400" />
              <Kpi icon={Hash} label="Token vào / ra" value={fmt.n(t.total_tokens)} sub={`↑ ${fmt.n(t.prompt_tokens)} · ↓ ${fmt.n(t.completion_tokens)}`} tone="text-sky-400" />
              <Kpi icon={Clock} label="Độ trễ TB" value={fmt.ms(t.avg_latency_ms)} sub="Lượt thành công" tone="text-amber-400" />
              <Kpi icon={Gauge} label="TTFT TB" value={fmt.ms(t.avg_ttft_ms)} sub={`${t.avg_tps ?? '—'} token/giây`} tone="text-fuchsia-400" />
              <Kpi icon={Cpu} label="Model đã dùng" value={fmt.n(t.models_used)} sub={`${stats!.byProvider.length} nhà cung cấp`} tone="text-violet-400" />
            </div>

            {t.calls === 0 ? (
              <div className="card p-10 text-center text-sm text-slate-400">Chưa có lượt gọi nào trong khoảng thời gian này. Hãy sang tab <b>Chat</b> để bắt đầu.</div>
            ) : (
              <>
                <div className="grid gap-4 lg:grid-cols-3">
                  <ChartCard title="Lượt gọi theo ngày (theo nhà cung cấp)" className="lg:col-span-2">
                    <ResponsiveContainer>
                      <BarChart data={dailyStack}>
                        <CartesianGrid stroke="#1e293b" vertical={false} />
                        <XAxis dataKey="day" {...AX} />
                        <YAxis allowDecimals={false} {...AX} />
                        <Tooltip {...TT} cursor={{ fill: '#1e293b' }} />
                        <Legend wrapperStyle={{ fontSize: 11 }} formatter={(v) => pName(String(v))} />
                        {dailyProviders.map((id) => <Bar key={id} dataKey={id} name={id} stackId="a" fill={pColor(id)} />)}
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartCard>
                  <ChartCard title="Tỉ trọng lượt gọi theo nhà cung cấp">
                    <ResponsiveContainer>
                      <PieChart>
                        <Pie data={stats!.byProvider} dataKey="calls" nameKey="provider_name" innerRadius={50} outerRadius={85} paddingAngle={2}
                          label={({ percent }) => `${Math.round((percent || 0) * 100)}%`} labelLine={false} fontSize={11}>
                          {stats!.byProvider.map((p) => <Cell key={p.provider} fill={p.color} stroke="#0f172a" />)}
                        </Pie>
                        <Tooltip {...TT} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </ChartCard>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <ChartCard title="Token tiêu thụ theo ngày">
                    <ResponsiveContainer>
                      <AreaChart data={stats!.daily.map((d) => ({ ...d, day: d.day.slice(5) }))}>
                        <CartesianGrid stroke="#1e293b" vertical={false} />
                        <XAxis dataKey="day" {...AX} />
                        <YAxis {...AX} tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : v)} />
                        <Tooltip {...TT} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Area type="monotone" dataKey="prompt_tokens" name="Token vào" stackId="1" stroke="#38bdf8" fill="#38bdf8" fillOpacity={0.3} />
                        <Area type="monotone" dataKey="completion_tokens" name="Token ra" stackId="1" stroke="#a78bfa" fill="#a78bfa" fillOpacity={0.3} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </ChartCard>
                  <ChartCard title="Thành công / lỗi theo ngày">
                    <ResponsiveContainer>
                      <BarChart data={stats!.daily.map((d) => ({ ...d, day: d.day.slice(5) }))}>
                        <CartesianGrid stroke="#1e293b" vertical={false} />
                        <XAxis dataKey="day" {...AX} />
                        <YAxis allowDecimals={false} {...AX} />
                        <Tooltip {...TT} cursor={{ fill: '#1e293b' }} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="success" name="Thành công" stackId="s" fill="#10b981" />
                        <Bar dataKey="errors" name="Lỗi" stackId="s" fill="#ef4444" />
                        <Bar dataKey="aborted" name="Đã dừng" stackId="s" fill="#f59e0b" />
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartCard>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <ChartCard title="Top 10 model theo lượt gọi">
                    <ResponsiveContainer>
                      <BarChart data={topModels} layout="vertical" margin={{ left: 10 }}>
                        <CartesianGrid stroke="#1e293b" horizontal={false} />
                        <XAxis type="number" allowDecimals={false} {...AX} />
                        <YAxis type="category" dataKey="label" width={170} {...AX} />
                        <Tooltip {...TT} cursor={{ fill: '#1e293b' }} />
                        <Bar dataKey="calls" name="Lượt gọi" radius={[0, 4, 4, 0]}>
                          {topModels.map((m) => <Cell key={m.provider + m.model} fill={m.color} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartCard>
                  <ChartCard title="Độ trễ trung bình theo model (thấp hơn = nhanh hơn)">
                    <ResponsiveContainer>
                      <BarChart data={latencyModels} layout="vertical" margin={{ left: 10 }}>
                        <CartesianGrid stroke="#1e293b" horizontal={false} />
                        <XAxis type="number" {...AX} tickFormatter={(v) => `${(v / 1000).toFixed(1)}s`} />
                        <YAxis type="category" dataKey="label" width={170} {...AX} />
                        <Tooltip {...TT} cursor={{ fill: '#1e293b' }} formatter={(v) => fmt.ms(Number(v))} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="avg_ttft_ms" name="TTFT" fill="#e879f9" radius={[0, 4, 4, 0]} />
                        <Bar dataKey="avg_latency_ms" name="Tổng độ trễ" fill="#f59e0b" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartCard>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <ChartCard title="Tỉ lệ lỗi theo nhà cung cấp (%)">
                    <ResponsiveContainer>
                      <BarChart data={stats!.byProvider}>
                        <CartesianGrid stroke="#1e293b" vertical={false} />
                        <XAxis dataKey="provider_name" {...AX} />
                        <YAxis {...AX} unit="%" />
                        <Tooltip {...TT} cursor={{ fill: '#1e293b' }} />
                        <Bar dataKey="error_rate" name="Tỉ lệ lỗi (%)" radius={[4, 4, 0, 0]}>
                          {stats!.byProvider.map((p) => <Cell key={p.provider} fill={p.color} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartCard>
                  <ChartCard title="Phân bố lượt gọi theo giờ trong ngày">
                    <ResponsiveContainer>
                      <BarChart data={stats!.hourly}>
                        <CartesianGrid stroke="#1e293b" vertical={false} />
                        <XAxis dataKey="hour" {...AX} tickFormatter={(h) => `${h}h`} />
                        <YAxis allowDecimals={false} {...AX} />
                        <Tooltip {...TT} cursor={{ fill: '#1e293b' }} labelFormatter={(h) => `${h}:00 – ${h}:59`} />
                        <Bar dataKey="calls" name="Lượt gọi" fill="#6366f1" radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartCard>
                </div>

                <div className="card overflow-hidden">
                  <h3 className="border-b border-slate-800 px-4 py-3 text-sm font-semibold text-slate-300">Bảng tổng hợp theo model</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-900 text-xs text-slate-400">
                        <tr>
                          {['Nhà cung cấp', 'Model', 'Lượt gọi', 'Thành công', 'Lỗi', 'Tỉ lệ lỗi', 'Token vào', 'Token ra', 'Độ trễ TB', 'TTFT TB', 'Token/s'].map((h) => (
                            <th key={h} className="whitespace-nowrap px-3 py-2 text-left font-medium">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {stats!.byModel.map((m) => (
                          <tr key={m.provider + m.model} className="border-t border-slate-800/70 hover:bg-slate-900/60">
                            <td className="whitespace-nowrap px-3 py-2"><span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: m.color }} />{m.provider_name}</td>
                            <td className="px-3 py-2 font-mono text-xs">{m.model}</td>
                            <td className="px-3 py-2 font-semibold">{fmt.n(m.calls)}</td>
                            <td className="px-3 py-2 text-emerald-400">{fmt.n(m.success)}</td>
                            <td className="px-3 py-2 text-red-400">{fmt.n(m.errors)}</td>
                            <td className="px-3 py-2">{fmt.pct(m.error_rate)}</td>
                            <td className="px-3 py-2">{fmt.n(m.prompt_tokens)}</td>
                            <td className="px-3 py-2">{fmt.n(m.completion_tokens)}</td>
                            <td className="whitespace-nowrap px-3 py-2">{fmt.ms(m.avg_latency_ms)}</td>
                            <td className="whitespace-nowrap px-3 py-2">{fmt.ms(m.avg_ttft_ms)}</td>
                            <td className="px-3 py-2">{m.avg_tps ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {stats!.topErrors.length > 0 && (
                  <div className="card overflow-hidden">
                    <h3 className="border-b border-slate-800 px-4 py-3 text-sm font-semibold text-slate-300">Lỗi thường gặp</h3>
                    <div className="divide-y divide-slate-800/70">
                      {stats!.topErrors.map((e, i) => (
                        <div key={i} className="flex gap-3 px-4 py-2.5 text-sm">
                          <span className="w-10 shrink-0 font-semibold text-red-400">×{e.count}</span>
                          <div className="min-w-0">
                            <div className="text-xs text-slate-400">{pName(e.provider)} · <span className="font-mono">{e.model}</span> · lần cuối {fmt.time(e.last_at)}</div>
                            <div className="break-words text-slate-300">{e.error_message}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
