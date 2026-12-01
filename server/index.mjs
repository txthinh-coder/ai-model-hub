// AI Model Hub — backend Express
import './logger.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { db, insertLog, localDayHour } from './db.mjs';
import { readEnv } from './env.mjs';
import { PROVIDERS, isConfigured, defaultModelsFor, getModels, openChatStream, preferredModel, getQuotaSnapshot, getOpenRouterKeyInfo } from './providers.mjs';
import { getStats, getLogs, exportCsv, exportXlsx } from './stats.mjs';
import { MAX_FILE_BYTES, parseAttachment, uploadMiddleware } from './attachments.mjs';
import { extractLinksContext } from './links.mjs';

const app = express();
app.use(express.json({ limit: '30mb' }));
app.use((req, res, next) => {
  if (!req.path.startsWith('/api')) return next();
  const t0 = performance.now();
  res.on('finish', () => {
    const ms = Math.round(performance.now() - t0);
    console.log(`${req.method} ${req.originalUrl} -> ${res.statusCode} (${ms} ms)`);
  });
  next();
});

const nowIso = () => new Date().toISOString();
const estimateTokens = (chars) => Math.max(1, Math.ceil(chars / 4));

// ---------- Providers ----------
app.get('/api/providers', async (_req, res) => {
  const env = readEnv();
  const { day } = localDayHour();
  const todayRows = db.prepare(`
    SELECT provider, COUNT(*) AS calls, SUM(status='error') AS errors, COALESCE(SUM(total_tokens), 0) AS tokens
    FROM usage_logs WHERE day = ? GROUP BY provider
  `).all(day);
  const todayMap = new Map(todayRows.map((r) => [r.provider, { calls: Number(r.calls), errors: Number(r.errors), tokens: Number(r.tokens) }]));
  const orKey = await getOpenRouterKeyInfo(env);

  res.json(Object.values(PROVIDERS).map((p) => {
    const q = getQuotaSnapshot(p.id) || {};
    const lastErr = db.prepare(`
      SELECT http_status, error_message, model, created_at FROM usage_logs
      WHERE provider = ? AND day = ? AND status = 'error' ORDER BY id DESC LIMIT 1
    `).get(p.id, day);
    return {
      id: p.id,
      name: p.name,
      color: p.color,
      local: !!p.local,
      configured: isConfigured(p, env),
      defaultModels: defaultModelsFor(p, env),
      today: todayMap.get(p.id) || { calls: 0, errors: 0, tokens: 0 },
      quota: {
        ...q,
        ...(p.id === 'openrouter' && orKey ? { openrouter: orKey } : {}),
        lastError: lastErr || null,
      },
    };
  }));
});

app.get('/api/providers/:id/models', async (req, res) => {
  try {
    res.json(await getModels(req.params.id, req.query.refresh === '1'));
  } catch (e) {
    res.status(400).json({ error: String(e.message || e) });
  }
});

// Gửi 1 câu ngắn để kiểm tra key/model (có ghi log)
app.post('/api/providers/:id/test', async (req, res) => {
  const p = PROVIDERS[req.params.id];
  if (!p) return res.status(404).json({ error: 'Provider không tồn tại' });
  const model = req.body?.model || (await preferredModel(p.id));
  if (!model) return res.json({ ok: false, error: 'Chưa có model nào' });
  const r = await runCompletion({ provider: p.id, model, messages: [{ role: 'user', content: 'Trả lời đúng 1 từ: OK' }], prompt: '[test] ping' });
  res.json({ ok: r.status === 'success', model, ...r.stats, reply: r.content.slice(0, 200), error: r.error });
});

// ---------- Conversations ----------
app.get('/api/conversations', (_req, res) => {
  res.json(db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
    FROM conversations c ORDER BY updated_at DESC LIMIT 300`).all());
});

app.get('/api/conversations/:id', (req, res) => {
  const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id);
  if (!conv) return res.status(404).json({ error: 'Không tìm thấy hội thoại' });
  const messages = db.prepare(`SELECT m.*, l.prompt_tokens, l.completion_tokens, l.latency_ms, l.ttft_ms, l.tokens_per_sec, l.tokens_estimated, l.status
    FROM messages m LEFT JOIN usage_logs l ON l.id = m.log_id WHERE m.conversation_id = ? ORDER BY m.id`).all(req.params.id)
    .map((m) => ({ ...m, attachments: m.attachments ? JSON.parse(m.attachments) : undefined }));
  res.json({ ...conv, messages });
});

app.patch('/api/conversations/:id', (req, res) => {
  const title = String(req.body?.title || '').trim().slice(0, 120);
  if (!title) return res.status(400).json({ error: 'Tiêu đề trống' });
  db.prepare('UPDATE conversations SET title = ? WHERE id = ?').run(title, req.params.id);
  res.json({ ok: true });
});

app.delete('/api/conversations/:id', (req, res) => {
  db.prepare('DELETE FROM conversations WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ---------- Core: gọi model dạng stream + đo lường ----------
/**
 * Chạy 1 lượt completion. onEvent(type, data) nhận các sự kiện delta/reasoning.
 * Luôn ghi 1 dòng usage_logs, trả về nội dung + thống kê.
 */
async function runCompletion({ provider, model, messages, temperature, conversationId, prompt, signal, onEvent = () => {} }) {
  const start = performance.now();
  let ttft = null;
  let content = '';
  let reasoning = '';
  let usage = null;
  let status = 'success';
  let error = null;
  let httpStatus = null;

  const payload = { model, messages };
  if (typeof temperature === 'number') payload.temperature = temperature;

  try {
    const r = await openChatStream(provider, payload, signal);
    httpStatus = r.status;
    if (!r.ok) {
      status = 'error';
      error = r.error;
    } else {
      const reader = r.res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let done = false;
      while (!done) {
        const { value, done: rdDone } = await reader.read();
        if (rdDone) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() ?? '';
        for (const line of lines) {
          const t = line.trim();
          if (!t.startsWith('data:')) continue;
          const data = t.slice(5).trim();
          if (data === '[DONE]') { done = true; break; }
          let chunk;
          try { chunk = JSON.parse(data); } catch { continue; }
          if (chunk.error) {
            status = 'error';
            error = typeof chunk.error === 'string' ? chunk.error : chunk.error.message || JSON.stringify(chunk.error);
            done = true;
            break;
          }
          if (chunk.usage) usage = chunk.usage;
          const delta = chunk.choices?.[0]?.delta || {};
          const rText = delta.reasoning_content || delta.reasoning || '';
          if (rText) {
            if (ttft === null) ttft = performance.now() - start;
            reasoning += rText;
            onEvent('reasoning', { content: rText });
          }
          if (delta.content) {
            if (ttft === null) ttft = performance.now() - start;
            content += delta.content;
            onEvent('delta', { content: delta.content });
          }
        }
      }
      if (status === 'success' && !content && !reasoning) {
        status = 'error';
        error = 'Model không trả về nội dung (có thể bị giới hạn/quá tải)';
      }
    }
  } catch (e) {
    if (signal?.aborted) {
      status = 'aborted';
      error = 'Người dùng dừng';
    } else {
      status = 'error';
      error = String(e?.cause?.message || e?.message || e);
    }
  }

  const latency = Math.round(performance.now() - start);
  const promptChars = messages.reduce((s, m) => {
    if (typeof m.content === 'string') return s + m.content.length;
    if (Array.isArray(m.content)) {
      return s + m.content.reduce((a, p) => a + (p.type === 'text' ? String(p.text || '').length : 256), 0);
    }
    return s;
  }, 0);
  const responseChars = content.length + reasoning.length;
  const estimated = !usage;
  const promptTokens = usage?.prompt_tokens ?? (status === 'error' ? 0 : estimateTokens(promptChars));
  const completionTokens = usage?.completion_tokens ?? (responseChars ? estimateTokens(responseChars) : 0);
  const genMs = ttft !== null ? latency - ttft : 0;
  const tps = completionTokens && genMs > 50 ? Math.round((completionTokens / (genMs / 1000)) * 10) / 10 : null;

  const stats = {
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    tokens_estimated: estimated ? 1 : 0,
    latency_ms: latency,
    ttft_ms: ttft !== null ? Math.round(ttft) : null,
    tokens_per_sec: tps,
  };
  const logId = insertLog({
    provider, model, conversation_id: conversationId, status, http_status: httpStatus, error_message: error,
    ...stats, prompt_chars: promptChars, response_chars: responseChars,
    prompt_preview: String(prompt || '').slice(0, 200),
  });
  if (status === 'success') {
    console.log(`AI ${provider}/${model} OK | ${latency}ms | ↑${promptTokens} ↓${completionTokens} tok`);
  } else {
    console.error(`AI ${provider}/${model} ${status.toUpperCase()} | ${latency}ms | ${error}`);
  }
  return { status, error, content, reasoning, stats, logId };
}

function systemPrompt(custom) {
  const now = new Date();
  const base = `Hôm nay là ${now.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })} (năm ${now.getFullYear()}). Trả lời bằng ngôn ngữ người dùng sử dụng, rõ ràng, dùng Markdown khi phù hợp.`;
  return custom ? `${base}\n\n${custom}` : base;
}

// ---------- Upload & trích xuất nội dung file đính kèm (tối đa 17 MB) ----------
app.post('/api/attachments', (req, res) => {
  uploadMiddleware.array('files', 5)(req, res, async (err) => {
    if (err) {
      const msg = err.code === 'LIMIT_FILE_SIZE'
        ? `File vượt quá giới hạn ${Math.round(MAX_FILE_BYTES / 1024 / 1024)} MB`
        : String(err.message || err);
      return res.status(400).json({ error: msg });
    }
    try {
      const files = req.files || [];
      if (!files.length) return res.status(400).json({ error: 'Không có file nào được gửi lên' });
      const parsed = [];
      for (const f of files) parsed.push(await parseAttachment(f));
      res.json({ files: parsed });
    } catch (e) {
      res.status(400).json({ error: String(e.message || e) });
    }
  });
});

app.post('/api/chat', async (req, res) => {
  const { provider, model, message, temperature, systemPrompt: custom, attachments = [] } = req.body || {};
  let { conversationId } = req.body || {};
  const p = PROVIDERS[provider];
  if (!p) return res.status(400).json({ error: 'Provider không hợp lệ' });
  if (!model) return res.status(400).json({ error: 'Chưa chọn model' });
  const textMsg = String(message || '').trim();
  if (!textMsg && !attachments.length) return res.status(400).json({ error: 'Tin nhắn trống' });
  if (!isConfigured(p)) return res.status(400).json({ error: `Chưa cấu hình ${p.keyVars.join(', ')} trong .env` });

  const textAttachments = attachments.filter((a) => a.kind === 'text' && a.text);
  const imageAttachments = attachments.filter((a) => a.kind === 'image' && a.dataUrl);
  const fileBlocks = textAttachments.map((a) =>
    `[Tệp đính kèm: ${a.name}${a.pages ? ` (${a.pages} trang)` : ''}]\n---\n${a.text}\n---`,
  );
  const linkBlocks = textMsg ? await extractLinksContext(textMsg).catch(() => []) : [];
  const fullUserText = [textMsg || 'Hãy phân tích tệp đính kèm sau.', ...fileBlocks, ...linkBlocks].join('\n\n');
  const userContent = imageAttachments.length
    ? [{ type: 'text', text: fullUserText }, ...imageAttachments.map((img) => ({ type: 'image_url', image_url: { url: img.dataUrl } }))]
    : fullUserText;

  const storedAttachments = attachments.map((a) =>
    a.kind === 'image'
      ? { kind: 'image', name: a.name, mime: a.mime, size: a.size, dataUrl: a.dataUrl }
      : { kind: 'text', name: a.name, mime: a.mime, size: a.size, pages: a.pages },
  );

  const ts = nowIso();
  if (!conversationId || !db.prepare('SELECT 1 FROM conversations WHERE id = ?').get(conversationId)) {
    conversationId = crypto.randomUUID();
    const title = (textMsg || attachments[0]?.name || 'Đính kèm').replace(/\s+/g, ' ').trim().slice(0, 60);
    db.prepare('INSERT INTO conversations (id, title, provider, model, created_at, updated_at) VALUES (?,?,?,?,?,?)')
      .run(conversationId, title, provider, model, ts, ts);
  }
  const history = db.prepare('SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 30').all(conversationId).reverse();
  db.prepare('INSERT INTO messages (conversation_id, role, content, attachments, created_at) VALUES (?,?,?,?,?)')
    .run(conversationId, 'user', textMsg || `(Đính kèm ${attachments.length} tệp)`, storedAttachments.length ? JSON.stringify(storedAttachments) : null, ts);

  const messages = [
    { role: 'system', content: systemPrompt(custom) },
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: userContent },
  ];

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  send('meta', { conversationId });

  const controller = new AbortController();
  let finished = false;
  res.on('close', () => { if (!finished) controller.abort(); });

  const temp = typeof temperature === 'number' ? temperature : undefined;
  const r = await runCompletion({
    provider, model, messages, temperature: temp, conversationId, prompt: textMsg || `[file] ${attachments.map((a) => a.name).join(', ')}`,
    signal: controller.signal, onEvent: send,
  });
  finished = true;

  if (r.content || r.reasoning) {
    db.prepare('INSERT INTO messages (conversation_id, role, content, reasoning, provider, model, log_id, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(conversationId, 'assistant', r.content, r.reasoning || null, provider, model, r.logId, nowIso());
  }
  db.prepare('UPDATE conversations SET updated_at = ?, provider = ?, model = ? WHERE id = ?').run(nowIso(), provider, model, conversationId);

  if (!res.writableEnded) {
    if (r.status === 'error') send('error', { message: r.error, logId: r.logId });
    send('done', { status: r.status, logId: r.logId, provider, model, ...r.stats });
    res.end();
  }
});

// ---------- Stats & export ----------
app.get('/api/stats', (req, res) => res.json(getStats(req.query)));
app.get('/api/logs', (req, res) => res.json(getLogs(req.query)));

app.get('/api/export.csv', (req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="ai-usage-logs-${Date.now()}.csv"`);
  res.send(exportCsv(req.query));
});

app.get('/api/export.xlsx', async (req, res) => {
  const buf = await exportXlsx(req.query);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="bao-cao-ai-usage-${Date.now()}.xlsx"`);
  res.send(Buffer.from(buf));
});

app.delete('/api/logs', (req, res) => {
  if (req.query.confirm !== 'yes') return res.status(400).json({ error: 'Thiếu xác nhận' });
  db.exec('DELETE FROM usage_logs');
  res.json({ ok: true });
});

// ---------- Phục vụ bản build (production) ----------
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const port = Number(readEnv().PORT) || 8787;
app.listen(port, () => {
  console.log(`\n  AI Model Hub API  →  http://localhost:${port}`);
  const env = readEnv();
  for (const p of Object.values(PROVIDERS)) {
    console.log(`   ${isConfigured(p, env) ? '✔' : '✖'} ${p.name}`);
  }
});
