/** Hook entry point. It fails open: whatever goes wrong, the tool's own output stands. */
import { fileURLToPath } from 'node:url';
import { loadConfig, skipped } from '../policy/config.ts';
import { dataDirectory, projectId, Store } from '../storage/store.ts';
import { replacement, type HookPayload } from './replace.ts';
import { routed } from './route.ts';
import { wrapped } from './wrap.ts';

const MAXIMUM_INPUT = 5_000_000;

async function main(): Promise<void> {
  let raw = '';
  for await (const chunk of process.stdin) {
    raw += chunk;
    if (raw.length > MAXIMUM_INPUT) return;
  }
  const payload = JSON.parse(raw) as HookPayload & { cwd?: string };
  const directory = process.env.CLAUDE_PROJECT_DIR || payload.cwd || process.cwd();
  const config = loadConfig(dataDirectory(), directory);
  let store: Store | undefined;
  const open = (): Store => (store ??= new Store(dataDirectory(), config));
  try {
    if (payload.hook_event_name === 'SessionStart') {
      open().purge();
      return;
    }
    if (!config.enabled) return;
    if (payload.hook_event_name === 'PreToolUse') {
      const call = payload as Parameters<typeof wrapped>[0];
      const input = routed(call, config) ?? wrapped(call, fileURLToPath(new URL('../aion.js', import.meta.url)), config);
      if (input) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: input } }));
      return;
    }
    const command = payload.tool_input?.command;
    if (typeof command === 'string' && skipped(command, config)) return;
    const updated = replacement(payload, projectId(directory), open);
    if (updated) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: updated } }));
  } finally {
    store?.close();
  }
}

main().catch((error: unknown) => {
  // the message only: never the payload
  process.stderr.write(`aion: ${error instanceof Error ? error.name : 'error'}; output left unchanged\n`);
});
