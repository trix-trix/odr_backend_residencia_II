#!/usr/bin/env node
// PostToolUse hook for Edit|Write|MultiEdit: formats the edited file with the
// repository's Prettier config. Files in .prettierignore are skipped by Prettier.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const input = JSON.parse(await new Response(process.stdin).text());
const target = input.tool_input?.file_path;
if (typeof target !== 'string') process.exit(0);

if (!/\.(ts|tsx|js|mjs|cjs|json|css|html|yaml|yml)$/.test(target)) process.exit(0);

const root = path.resolve(process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd());
const file = path.resolve(root, target);
const rel = path.relative(root, file).replaceAll('\\', '/');
if (rel.startsWith('..')) process.exit(0);

// shadcn output: reformatting it would only churn the next `shadcn add --overwrite`.
const generated = [
  'apps/web/src/components/ui/',
  'apps/web/src/hooks/use-mobile.ts',
  'apps/web/src/lib/utils.ts',
];
if (generated.some((prefix) => rel.startsWith(prefix))) process.exit(0);

try {
  const prettier = createRequire(path.join(root, 'package.json')).resolve(
    'prettier/bin/prettier.cjs',
  );
  execFileSync(process.execPath, [prettier, '--write', '--ignore-unknown', file], {
    cwd: root,
    stdio: 'ignore',
    timeout: 20_000,
  });
} catch {
  // A formatting failure must never block the edit; `pnpm format:check` reports it.
}
