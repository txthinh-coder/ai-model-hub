// SQLite tích hợp sẵn trong Node (node:sqlite) — không cần cài thư viện native
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'hub.db'));

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  provider TEXT,
  model TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  reasoning TEXT,
  provider TEXT,
  model TEXT,
  log_id INTEGER,
  attachments TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, id);

CREATE TABLE IF NOT EXISTS usage_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,          -- ISO UTC
  day TEXT NOT NULL,                 -- YYYY-MM-DD theo giờ máy
  hour INTEGER NOT NULL,             -- 0-23 theo giờ máy
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  conversation_id TEXT,
  status TEXT NOT NULL,              -- success | error | aborted
  http_status INTEGER,
  error_message TEXT,
  prompt_tokens INTEGER DEFAULT 0,
  completion_tokens INTEGER DEFAULT 0,
  total_tokens INTEGER DEFAULT 0,
  tokens_estimated INTEGER DEFAULT 0, -- 1 = ước lượng (provider không trả usage)
  latency_ms INTEGER,
  ttft_ms INTEGER,                   -- time to first token
  tokens_per_sec REAL,
  prompt_chars INTEGER,
  response_chars INTEGER,
  prompt_preview TEXT
);
CREATE INDEX IF NOT EXISTS idx_logs_day ON usage_logs(day);
CREATE INDEX IF NOT EXISTS idx_logs_provider ON usage_logs(provider, model);
`);

// Nâng cấp DB cũ nếu chưa có cột attachments
const msgCols = db.prepare('PRAGMA table_info(messages)').all().map((c) => c.name);
if (!msgCols.includes('attachments')) db.exec('ALTER TABLE messages ADD COLUMN attachments TEXT');

export function localDayHour(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return {
    day: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    hour: d.getHours(),
  };
}

const insertLogStmt = db.prepare(`
INSERT INTO usage_logs (created_at, day, hour, provider, model, conversation_id, status, http_status,
  error_message, prompt_tokens, completion_tokens, total_tokens, tokens_estimated, latency_ms, ttft_ms,
  tokens_per_sec, prompt_chars, response_chars, prompt_preview)
VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);

export function insertLog(l) {
  const now = new Date();
  const { day, hour } = localDayHour(now);
  const r = insertLogStmt.run(
    now.toISOString(), day, hour, l.provider, l.model, l.conversation_id ?? null, l.status,
    l.http_status ?? null, l.error_message ?? null, l.prompt_tokens ?? 0, l.completion_tokens ?? 0,
    (l.prompt_tokens ?? 0) + (l.completion_tokens ?? 0), l.tokens_estimated ? 1 : 0,
    l.latency_ms ?? null, l.ttft_ms ?? null, l.tokens_per_sec ?? null, l.prompt_chars ?? 0,
    l.response_chars ?? 0, l.prompt_preview ?? null,
  );
  return Number(r.lastInsertRowid);
}
