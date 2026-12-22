// Fences on which layer may import which, with no exemptions
//
// A target matches either the file's resolved path in the repo or a bare package name
// That way two different relative paths to the same file are treated the same
import path from 'node:path';
import type { Rule } from 'eslint';
import type { Node } from 'estree';

interface Fence {
  name: string;
  from: RegExp;
  except?: RegExp;
  disallow: RegExp;
  message: string;
}

const FENCES: readonly Fence[] = [
  {
    name: 'domain-no-ui',
    from: /^src\/(core|lib|constants)\//,
    disallow: /^(src\/(ui|hooks)\/|react$|react-dom$)/,
    message: 'core/, lib/ and constants/ sit below the UI: they may not import React, hooks or UI components.',
  },
  {
    name: 'lib-no-core',
    // lib/admin is the console admin tool, which is an app feature, not a utility
    from: /^src\/lib\/(?!admin\/)/,
    disallow: /^src\/core\//,
    message: 'lib/ is generic utilities: it may not import core/ (move the code into core/, or pass the value in).',
  },
  {
    name: 'rules-no-runtime',
    from: /^src\/core\/systems\/(gameplay|notes|timing|replays|scoring|mods)\//,
    disallow: /^(src\/core\/(managers|services|play|query)\/|firebase\/)/,
    message: 'Game rules must run anywhere (the server re-judges replays with them): no audio/settings singletons, services, queries or core/play (the live-run layer). Take the value as a parameter, or ask the injected fx (gameplay/judgmentFx.ts).',
  },
  {
    name: 'firebase-adapter',
    from: /^src\//,
    // The platform layer: the SDK setup, auth, and the RTDB adapters
    except: /^src\/core\/services\//,
    disallow: /^(src\/core\/services\/firebase$|firebase\/)/,
    message: 'Only the platform layer (core/services) talks to the Firebase SDK; read the signed-in user as authSession.currentUser (core/services/auth.ts).',
  },
  {
    name: 'shared-standalone',
    from: /^shared\//,
    disallow: /^(src|functions)\//,
    message: 'shared/ is imported by both client and server, so it may import neither.',
  },
  {
    name: 'server-no-client',
    from: /^functions\//,
    disallow: /^src\//,
    message: 'The server may not import client source; shared code belongs in shared/.',
  },
];

function targetOf(spec: string, fileRel: string): string {
  if (spec.startsWith('.')) {
    return path.posix.normalize(path.posix.join(path.posix.dirname(fileRel), spec)).replace(/\.(js|jsx|mjs|cjs|ts|tsx)$/, '');
  }
  return spec;
}

const rule: Rule.RuleModule = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    const rel = path.relative(context.cwd, context.filename).split(path.sep).join('/');
    const fences = FENCES.filter((f) => f.from.test(rel) && !(f.except && f.except.test(rel)));
    if (!fences.length) return {};

    function check(node: Node, spec: unknown): void {
      if (typeof spec !== 'string') return;
      const target = targetOf(spec, rel);
      for (const f of fences) {
        if (!f.disallow.test(target)) continue;
        context.report({ node, message: `[${f.name}] ${f.message} (${spec})` });
      }
    }

    return {
      ImportDeclaration: (n) => check(n, n.source.value),
      ExportNamedDeclaration: (n) => n.source && check(n, n.source.value),
      ExportAllDeclaration: (n) => check(n, n.source.value),
      ImportExpression: (n) => n.source.type === 'Literal' && check(n, n.source.value),
      CallExpression: (n) => {
        if (n.callee.type === 'Identifier' && n.callee.name === 'require' &&
            n.arguments[0]?.type === 'Literal') check(n, n.arguments[0].value);
      },
    };
  },
};

export default { rules: { layers: rule } };
