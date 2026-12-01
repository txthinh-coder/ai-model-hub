// Đọc .env động (mỗi lần gọi) để đổi key không cần khởi động lại server
import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

const ENV_PATH = path.resolve(process.cwd(), '.env');

export function readEnv() {
  let fileVars = {};
  try {
    const raw = fs.readFileSync(ENV_PATH, 'utf8').replace(/^\uFEFF/, '');
    fileVars = parseEnv(raw);
  } catch {
    /* không có .env */
  }
  return { ...process.env, ...fileVars };
}
