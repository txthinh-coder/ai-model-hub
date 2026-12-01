// Ghi log song song ra màn hình console và thư mục logs/ (mỗi ngày 1 file)
import fs from 'node:fs';
import path from 'node:path';

const LOGS_DIR = path.resolve(process.cwd(), 'logs');
fs.mkdirSync(LOGS_DIR, { recursive: true });

function todayFile() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return path.join(LOGS_DIR, `server-${day}.log`);
}

let currentFile = '';
let stream = null;

function getStream() {
  const file = todayFile();
  if (file !== currentFile) {
    if (stream) stream.end();
    currentFile = file;
    stream = fs.createWriteStream(file, { flags: 'a', encoding: 'utf8' });
  }
  return stream;
}

function tee(origWrite, prefix = '') {
  return function (chunk, encoding, cb) {
    const text = typeof chunk === 'string' ? chunk : chunk.toString(typeof encoding === 'string' ? encoding : 'utf8');
    const ts = new Date().toLocaleTimeString('vi-VN', { hour12: false });
    const lines = text.split(/\r?\n/);
    const stamped = lines
      .map((l, i) => (l || i < lines.length - 1 ? (l ? `[${ts}]${prefix} ${l}` : '') : ''))
      .join('\n');
    if (stamped) getStream().write(stamped);
    return origWrite.call(this, chunk, encoding, cb);
  };
}

process.stdout.write = tee(process.stdout.write.bind(process.stdout));
process.stderr.write = tee(process.stderr.write.bind(process.stderr), ' [ERR]');

export function logLine(msg) {
  const ts = new Date().toLocaleTimeString('vi-VN', { hour12: false });
  console.log(`[${ts}] ${msg}`);
}
