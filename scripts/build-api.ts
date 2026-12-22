// Compiles the API into .deploy/, laid out like the server with app/ beside shared/
// Each .ts becomes a CommonJS .js in the same place, so __dirname paths to the workers
// and the judge bundle still work
//
//   node scripts/build-api.ts
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, '.deploy');

// Never shipped: dependencies install on the server, and secrets and tests stay local
const SKIP = /^(node_modules|test|\.local-storage|\.env.*|tsconfig\.json|jest\..*|.*\.d\.ts)$/;

async function compile(from: string, to: string): Promise<void> {
  const sources: string[] = [];
  fs.cpSync(from, to, {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(from, src);
      if (rel && rel.split(path.sep).some((part) => SKIP.test(part))) return false;
      if (src.endsWith('.ts')) {
        sources.push(src);
        return false;
      }
      return true;
    },
  });
  await build({
    entryPoints: sources,
    outdir: to,
    outbase: from,
    format: 'cjs',
    platform: 'node',
    target: 'node22',
    logLevel: 'warning',
  });
}

fs.rmSync(out, { recursive: true, force: true });
await compile(path.join(root, 'functions'), path.join(out, 'app'));
await compile(path.join(root, 'shared'), path.join(out, 'shared'));
// The compiled shared/ is CommonJS, no matter what its source package says
fs.writeFileSync(path.join(out, 'shared', 'package.json'), '{ "type": "commonjs" }\n');
console.log(`wrote ${path.relative(root, out)}/`);
