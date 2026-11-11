#!/usr/bin/env node
// PreToolUse hook for Edit|Write|MultiEdit: refuses edits to files the project
// forbids touching by hand (see AGENTS.md, "Validation and working-tree care").
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const input = JSON.parse(await new Response(process.stdin).text());
const target = input.tool_input?.file_path;
if (typeof target !== 'string') process.exit(0);

const root = path.resolve(process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd());
const rel = path.relative(root, path.resolve(root, target)).replaceAll('\\', '/');
if (rel.startsWith('..')) process.exit(0);

function deny(reason) {
  process.stderr.write(`${reason}\n`);
  process.exit(2);
}

if (/(^|\/)(dist|\.turbo)\//.test(rel)) {
  deny(`${rel} is build output; change the source and rebuild instead.`);
}
if (rel.startsWith('apps/api/drizzle/meta/')) {
  deny(
    'apps/api/drizzle/meta is drizzle-kit state. Edit apps/api/src/db/schema.ts and run ' +
      '`pnpm --filter @residencia/api db:generate --name <change>` instead.',
  );
}
if (rel === 'pnpm-lock.yaml') {
  deny('pnpm-lock.yaml is generated; change package.json and run `pnpm install`.');
}
if (/(^|\/)\.env(\.|$)/.test(rel) && !rel.endsWith('.env.example')) {
  deny(`${rel} holds local secrets; edit .env.example for documented settings.`);
}

// A migration already committed may have been applied to a shared database, so
// only an untracked one (just generated, still being reviewed) can be edited.
if (/^apps\/api\/drizzle\/[^/]+\.sql$/.test(rel)) {
  let tracked = true;
  try {
    execFileSync('git', ['ls-files', '--error-unmatch', '--', rel], {
      cwd: root,
      stdio: 'ignore',
    });
  } catch {
    tracked = false;
  }
  if (tracked) {
    deny(
      `${rel} is a committed migration and may already be applied. Never edit it: change ` +
        'schema.ts and generate a new migration.',
    );
  }
}
