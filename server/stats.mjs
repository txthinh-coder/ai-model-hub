// Thống kê lượt sử dụng phục vụ dashboard + xuất báo cáo
import ExcelJS from 'exceljs';
import { db, localDayHour } from './db.mjs';
import { PROVIDERS } from './providers.mjs';

export function buildWhere(q = {}) {
  const conds = [];
  const params = [];
  if (q.from) { conds.push('day >= ?'); params.push(String(q.from)); }
  if (q.to) { conds.push('day <= ?'); params.push(String(q.to)); }
  if (q.provider) { conds.push('provider = ?'); params.push(String(q.provider)); }
  if (q.model) { conds.push('model = ?'); params.push(String(q.model)); }
  if (q.status) { conds.push('status = ?'); params.push(String(q.status)); }
  if (q.search) { conds.push('(prompt_preview LIKE ? OR error_message LIKE ? OR model LIKE ?)'); const s = `%${q.search}%`; params.push(s, s, s); }
  return { where: conds.length ? `WHERE ${conds.join(' AND ')}` : '', params };
}

const AGG = `
  COUNT(*) AS calls,
  SUM(status = 'success') AS success,
  SUM(status = 'error') AS errors,
  SUM(status = 'aborted') AS aborted,
  COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
  COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
  COALESCE(SUM(total_tokens), 0) AS total_tokens,
  ROUND(AVG(CASE WHEN status = 'success' THEN latency_ms END)) AS avg_latency_ms,
  ROUND(AVG(CASE WHEN status = 'success' THEN ttft_ms END)) AS avg_ttft_ms,
  ROUND(AVG(CASE WHEN status = 'success' AND tokens_per_sec > 0 THEN tokens_per_sec END), 1) AS avg_tps
`;

const num = (o) => {
  const out = {};
  for (const [k, v] of Object.entries(o)) out[k] = typeof v === 'bigint' ? Number(v) : v;
  out.error_rate = out.calls ? Math.round((out.errors / out.calls) * 1000) / 10 : 0;
  return out;
};

function fillDays(rows, from, to) {
  if (!rows.length && !(from && to)) return rows;
  const start = new Date(`${from || rows[0].day}T00:00:00`);
  const end = new Date(`${to || rows[rows.length - 1].day}T00:00:00`);
  const map = new Map(rows.map((r) => [r.day, r]));
  const out = [];
  for (let d = new Date(start); d <= end && out.length < 1000; d.setDate(d.getDate() + 1)) {
    const day = localDayHour(d).day;
    out.push(map.get(day) || { day, calls: 0, success: 0, errors: 0, aborted: 0, prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, avg_latency_ms: null, avg_ttft_ms: null, avg_tps: null, error_rate: 0 });
  }
  return out;
}

export function getStats(q = {}) {
  const { where, params } = buildWhere(q);
  const totals = num(db.prepare(`SELECT ${AGG}, COUNT(DISTINCT provider || '/' || model) AS models_used, COUNT(DISTINCT day) AS active_days, MIN(created_at) AS first_at, MAX(created_at) AS last_at FROM usage_logs ${where}`).get(...params));
  const byProvider = db.prepare(`SELECT provider, ${AGG} FROM usage_logs ${where} GROUP BY provider ORDER BY calls DESC`).all(...params)
    .map((r) => ({ ...num(r), provider_name: PROVIDERS[r.provider]?.name || r.provider, color: PROVIDERS[r.provider]?.color || '#64748b' }));
  const byModel = db.prepare(`SELECT provider, model, ${AGG}, MAX(created_at) AS last_at FROM usage_logs ${where} GROUP BY provider, model ORDER BY calls DESC`).all(...params)
    .map((r) => ({ ...num(r), provider_name: PROVIDERS[r.provider]?.name || r.provider, color: PROVIDERS[r.provider]?.color || '#64748b' }));
  const daily = fillDays(db.prepare(`SELECT day, ${AGG} FROM usage_logs ${where} GROUP BY day ORDER BY day`).all(...params).map(num), q.from, q.to);
  const dailyByProvider = db.prepare(`SELECT day, provider, COUNT(*) AS calls FROM usage_logs ${where} GROUP BY day, provider`).all(...params).map(num);
  const hourlyRows = db.prepare(`SELECT hour, COUNT(*) AS calls FROM usage_logs ${where} GROUP BY hour`).all(...params);
  const hourly = Array.from({ length: 24 }, (_, h) => ({ hour: h, calls: Number(hourlyRows.find((r) => Number(r.hour) === h)?.calls || 0) }));
  const { where: w2, params: p2 } = buildWhere({ ...q, status: 'error' });
  const topErrors = db.prepare(`SELECT provider, model, error_message, COUNT(*) AS count, MAX(created_at) AS last_at FROM usage_logs ${w2} GROUP BY provider, model, error_message ORDER BY count DESC LIMIT 15`).all(...p2).map(num);
  return { totals, byProvider, byModel, daily, dailyByProvider, hourly, topErrors };
}

export function getLogs(q = {}) {
  const { where, params } = buildWhere(q);
  const limit = Math.min(Number(q.limit) || 50, 5000);
  const offset = Number(q.offset) || 0;
  const total = Number(db.prepare(`SELECT COUNT(*) AS c FROM usage_logs ${where}`).get(...params).c);
  const rows = db.prepare(`SELECT * FROM usage_logs ${where} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...params, limit, offset);
  return { total, rows };
}

const LOG_COLUMNS = [
  ['id', 'ID'], ['created_at', 'Thời điểm (UTC)'], ['day', 'Ngày'], ['hour', 'Giờ'], ['provider', 'Nhà cung cấp'],
  ['model', 'Model'], ['status', 'Trạng thái'], ['http_status', 'HTTP'], ['prompt_tokens', 'Token vào'],
  ['completion_tokens', 'Token ra'], ['total_tokens', 'Tổng token'], ['tokens_estimated', 'Token ước lượng (1=có)'],
  ['latency_ms', 'Độ trễ (ms)'], ['ttft_ms', 'TTFT (ms)'], ['tokens_per_sec', 'Token/giây'],
  ['prompt_chars', 'Ký tự prompt'], ['response_chars', 'Ký tự trả lời'], ['error_message', 'Lỗi'], ['prompt_preview', 'Trích prompt'],
];

const csvCell = (v) => {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function exportCsv(q) {
  const { rows } = getLogs({ ...q, limit: 1000000 });
  const lines = [LOG_COLUMNS.map((c) => c[1]).join(',')];
  for (const r of rows) lines.push(LOG_COLUMNS.map(([k]) => csvCell(r[k])).join(','));
  return '\uFEFF' + lines.join('\r\n');
}

const AGG_COLUMNS = [
  ['calls', 'Lượt gọi', 12], ['success', 'Thành công', 12], ['errors', 'Lỗi', 10], ['error_rate', 'Tỉ lệ lỗi (%)', 13],
  ['prompt_tokens', 'Token vào', 13], ['completion_tokens', 'Token ra', 13], ['total_tokens', 'Tổng token', 13],
  ['avg_latency_ms', 'Độ trễ TB (ms)', 15], ['avg_ttft_ms', 'TTFT TB (ms)', 14], ['avg_tps', 'Token/giây TB', 14],
];

function addSheet(wb, name, columns, rows) {
  const ws = wb.addWorksheet(name);
  ws.columns = columns.map(([key, header, width]) => ({ key, header, width: width || 16 }));
  ws.addRows(rows);
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return ws;
}

export async function exportXlsx(q) {
  const s = getStats(q);
  const { rows } = getLogs({ ...q, limit: 1000000 });
  const wb = new ExcelJS.Workbook();
  wb.creator = 'AI Model Hub';
  wb.created = new Date();

  const t = s.totals;
  const overview = wb.addWorksheet('Tổng quan');
  overview.columns = [{ width: 32 }, { width: 28 }];
  overview.addRows([
    ['BÁO CÁO THỐNG KÊ SỬ DỤNG MODEL AI'],
    ['Ngày xuất', new Date().toLocaleString('vi-VN')],
    ['Khoảng thời gian', `${q.from || 'đầu'} → ${q.to || 'nay'}`],
    ['Bộ lọc nhà cung cấp', q.provider || 'Tất cả'],
    [],
    ['Tổng lượt gọi', t.calls], ['Thành công', t.success], ['Lỗi', t.errors], ['Đã hủy', t.aborted],
    ['Tỉ lệ lỗi (%)', t.error_rate], ['Tổng token vào', t.prompt_tokens], ['Tổng token ra', t.completion_tokens],
    ['Tổng token', t.total_tokens], ['Độ trễ TB (ms)', t.avg_latency_ms], ['TTFT TB (ms)', t.avg_ttft_ms],
    ['Token/giây TB', t.avg_tps], ['Số model đã dùng', t.models_used], ['Số ngày hoạt động', t.active_days],
  ]);
  overview.getRow(1).font = { bold: true, size: 14 };
  for (let i = 6; i <= 18; i++) overview.getCell(`A${i}`).font = { bold: true };

  addSheet(wb, 'Theo nhà cung cấp', [['provider_name', 'Nhà cung cấp', 24], ...AGG_COLUMNS], s.byProvider);
  addSheet(wb, 'Theo model', [['provider_name', 'Nhà cung cấp', 22], ['model', 'Model', 44], ...AGG_COLUMNS], s.byModel);
  addSheet(wb, 'Theo ngày', [['day', 'Ngày', 14], ...AGG_COLUMNS], s.daily);
  addSheet(wb, 'Theo giờ', [['hour', 'Giờ', 8], ['calls', 'Lượt gọi', 12]], s.hourly);
  addSheet(wb, 'Lỗi thường gặp', [['provider', 'Nhà cung cấp', 16], ['model', 'Model', 40], ['count', 'Số lần', 10], ['error_message', 'Thông báo lỗi', 90], ['last_at', 'Lần cuối (UTC)', 24]], s.topErrors);
  addSheet(wb, 'Nhật ký chi tiết', LOG_COLUMNS.map(([k, h]) => [k, h, k === 'model' ? 40 : k === 'error_message' || k === 'prompt_preview' ? 60 : 14]), rows);

  return wb.xlsx.writeBuffer();
}
