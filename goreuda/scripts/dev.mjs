// 개발 모드: 백엔드(4000)와 프론트엔드(5173)를 함께 실행합니다.
import { spawn } from 'node:child_process';

const run = (name, args, cwd) => {
  const p = spawn('npm', args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  p.on('exit', (code) => { console.log(`[${name}] 종료 (${code})`); process.exit(code ?? 0); });
  return p;
};
const procs = [run('backend', ['run', 'dev'], 'backend'), run('frontend', ['run', 'dev'], 'frontend')];
process.on('SIGINT', () => { procs.forEach((p) => p.kill('SIGINT')); process.exit(0); });
