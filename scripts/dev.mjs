import { spawn } from 'node:child_process';

const TOKEN = 'development';
const start = (command, parameters) =>
  spawn(command, parameters, { stdio: 'inherit', env: { ...process.env, DISTROSMITH_TOKEN: TOKEN } });
const running = [
  start('npx', ['tsx', 'watch', 'packages/server/src/cli.ts', 'serve', '--port', '4310', '--token', TOKEN]),
  start('npx', ['vite', '--config', 'packages/gui/vite.config.ts']),
];
const stop = () => running.forEach((program) => program.kill());
process.on('SIGINT', stop).on('SIGTERM', stop);
running.forEach((program) => program.once('exit', stop));
