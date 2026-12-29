/** Turns a PostToolUse payload into a replacement in the tool's own output shape, or nothing. */
import { compress, filterableCategory, marker } from '../filters/compress.ts';
import { holdsSecret } from '../policy/secrets.ts';
import type { Store } from '../storage/store.ts';

export interface HookPayload {
  hook_event_name?: unknown;
  tool_name?: unknown;
  tool_input?: { command?: unknown };
  tool_response?: Record<string, unknown>;
}

export function replacement(payload: HookPayload, project: string, store: () => Store): Record<string, unknown> | null {
  const { hook_event_name: event, tool_name: tool, tool_response: response } = payload;
  if (event !== 'PostToolUse' || !response || typeof response !== 'object') return null;

  let field: 'stdout' | 'content';
  let category;
  if (tool === 'Bash' || tool === 'PowerShell') {
    // above 30,000 characters Claude Code already shows only a short preview; there is nothing to save
    if (response.persistedOutputPath || response.interrupted || response.isImage) return null;
    const command = payload.tool_input?.command;
    category = typeof command === 'string' ? filterableCategory(command) : null;
    field = 'stdout';
  } else if (tool === 'Grep' && response.mode === 'content') {
    category = 'search' as const;
    field = 'content';
  } else return null;

  const original = response[field];
  if (!category || typeof original !== 'string' || holdsSecret(original)) return null;
  const compressed = compress(category, original);
  if (!compressed) return null;

  // stored before anything is replaced: if this throws, the original stays in place
  const { handle } = store().save(project, String(tool), original, compressed.text.length);
  return { ...response, [field]: `${marker(compressed, handle)}\n${compressed.text}` };
}
