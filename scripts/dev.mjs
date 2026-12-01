// Chạy song song backend (Express :8787) và frontend (Vite :5174)
import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npm = isWin ? 'npm.cmd' : 'npm';

const procs = [
  spawn(npm, ['run', 'dev:server'], { stdio: 'inherit', shell: isWin }),
  spawn(npm, ['run', 'dev:web'], { stdio: 'inherit', shell: isWin }),
];

const stop = () => {
  for (const p of procs) {
    try { p.kill(); } catch { /* ignore */ }
  }
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const p of procs) p.on('exit', (code) => { if (code) stop(); });
