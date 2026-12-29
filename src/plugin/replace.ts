/** Turns a PostToolUse payload into a replacement in the tool's own output shape, or nothing. */
import { shrink } from '../context/shrink.ts';
import { filterableCategory, type Kind } from '../filters/compress.ts';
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
  let kind: Kind | null;
  if (tool === 'Bash' || tool === 'PowerShell') {
    // above 30,000 characters Claude Code already shows only a short preview; there is nothing to save
    if (response.persistedOutputPath || response.interrupted || response.isImage) return null;
    const command = payload.tool_input?.command;
    kind = typeof command === 'string' ? filterableCategory(command) : null;
    field = 'stdout';
  } else if (tool === 'Grep' && response.mode === 'content') {
    kind = 'search';
    field = 'content';
  } else return null;

  const original = response[field];
  if (!kind || typeof original !== 'string') return null;
  const shown = shrink(kind, original, project, String(tool), store);
  return shown === null ? null : { ...response, [field]: shown };
}
