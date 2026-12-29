/** Hook entry point. It fails open: whatever goes wrong, the tool's own output stands. */
import { projectId, Store } from '../storage/store.ts';
import { replacement, type HookPayload } from './replace.ts';

const MAXIMUM_INPUT = 5_000_000;

async function main(): Promise<void> {
  let raw = '';
  for await (const chunk of process.stdin) {
    raw += chunk;
    if (raw.length > MAXIMUM_INPUT) return;
  }
  const payload = JSON.parse(raw) as HookPayload & { cwd?: string };
  let store: Store | undefined;
  const open = (): Store => (store ??= new Store());
  try {
    if (payload.hook_event_name === 'SessionStart') {
      open().purge();
      return;
    }
    const project = projectId(process.env.CLAUDE_PROJECT_DIR || payload.cwd || process.cwd());
    const updated = replacement(payload, project, open);
    if (updated) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: updated } }));
  } finally {
    store?.close();
  }
}

main().catch((error: unknown) => {
  // the message only: never the payload
  process.stderr.write(`aion: ${error instanceof Error ? error.name : 'error'}; output left unchanged\n`);
});
