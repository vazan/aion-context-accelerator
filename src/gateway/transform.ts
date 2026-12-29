/**
 * Rewrites a Messages request. Only tool results that are new in this request are shortened, the choice is
 * written to a ledger before sending, and every later request gets the same bytes, so history never changes.
 */
import { createHash } from 'node:crypto';
import { shrink } from '../context/shrink.ts';
import { filterableCategory, type Kind } from '../filters/compress.ts';
import type { Store } from '../storage/store.ts';

export class HistoryMismatch extends Error {}

export interface Transformed {
  body: string;
  changed: number;
}

function kindOf(use: any): Kind | null {
  if (use?.name === 'Bash' || use?.name === 'PowerShell') {
    const command = use.input?.command;
    return typeof command === 'string' ? filterableCategory(command) : null;
  }
  return use?.name === 'Grep' && use.input?.output_mode === 'content' ? 'search' : null;
}

/** The text of a tool result, with a way to set it. Results holding anything but one text stay as they are. */
function textOf(block: any): [string, (next: string) => void] | null {
  if (typeof block.content === 'string') return [block.content, (next) => (block.content = next)];
  const only = Array.isArray(block.content) && block.content.length === 1 ? block.content[0] : null;
  return only?.type === 'text' && typeof only.text === 'string' ? [only.text, (next) => (only.text = next)] : null;
}

export function transform(body: string, project: string, store: Store): Transformed {
  const unchanged = { body, changed: 0 };
  let request: any;
  try {
    request = JSON.parse(body);
  } catch {
    return unchanged;
  }
  const messages = request?.messages;
  if (!Array.isArray(messages)) return unchanged;
  // re-encoding is only safe when it reproduces the client's bytes exactly
  const exact = JSON.stringify(request) === body;
  const final = messages.findLastIndex((m: any) => m?.role === 'user');
  let changed = 0;

  messages.forEach((message: any, i: number) => {
    if (message?.role !== 'user' || !Array.isArray(message.content)) return;
    for (const block of message.content) {
      if (block?.type !== 'tool_result') continue;
      const found = textOf(block);
      if (!found) continue;
      const [original, set] = found;
      const key = createHash('sha256').update(JSON.stringify([block.tool_use_id, original])).digest('hex');
      let next = store.ledgerGet(project, key);
      if (next !== undefined && !exact) throw new HistoryMismatch('this request cannot be rewritten the same way as before');
      if (next === undefined && i === final && exact) {
        const before = messages[i - 1]?.content;
        const use = Array.isArray(before) ? before.find((b: any) => b?.type === 'tool_use' && b.id === block.tool_use_id) : undefined;
        const kind = kindOf(use);
        const shown = kind && shrink(kind, original, project, use.name, () => store);
        if (shown) {
          store.ledgerPut(project, key, shown);
          next = shown;
        }
      }
      if (next !== undefined) {
        set(next);
        changed++;
      }
    }
  });
  return changed ? { body: JSON.stringify(request), changed } : unchanged;
}
