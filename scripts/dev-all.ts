#!/usr/bin/env node
// Runs the emulators, the API and Vite in one terminal with labelled lines (after `npm run setup`)
import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const parts = [
  { name: 'firebase', color: 33, cmd: 'npm', args: ['run', 'dev:emulators'] },
  { name: 'api', color: 36, cmd: 'npm', args: ['run', 'dev:api'] },
  { name: 'vite', color: 35, cmd: 'npm', args: ['run', 'dev'] },
];
const width = Math.max(...parts.map((p) => p.name.length));
const children: ChildProcessWithoutNullStreams[] = [];
let stopping = false;

function stop(code = 0): void {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill('SIGINT');
  setTimeout(() => process.exit(code), 3000).unref();
}

for (const part of parts) {
  const label = `\x1b[${part.color}m${part.name.padEnd(width)}\x1b[0m │ `;
  const child = spawn(part.cmd, part.args, {
    cwd: root, shell: process.platform === 'win32', env: { ...process.env, FORCE_COLOR: '1' },
  });
  children.push(child);
  for (const stream of [child.stdout, child.stderr]) {
    let pending = '';
    stream.on('data', (chunk: Buffer) => {
      const lines = (pending + chunk).split('\n');
      pending = lines.pop()!;
      for (const line of lines) process.stdout.write(label + line + '\n');
    });
  }
  child.on('exit', (code) => {
    if (!stopping) {
      console.log(`${label}exited (${code}); stopping the rest`);
      stop(code || 1);
    }
  });
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
