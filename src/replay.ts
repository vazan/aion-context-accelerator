/**
 * Offline benchmark: runs the filters over tool results already recorded in local transcripts.
 * Nothing is stored or sent; only numbers and fixed category names come out.
 */
import { createReadStream, statSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { compress, filterableCategory, type Kind } from './filters/compress.ts';
import { holdsSecret } from './policy/secrets.ts';
import { findTranscripts } from './transcripts.ts';

export interface Row {
  results: number;
  shortened: number;
  characters: number;
  after: number;
}

export interface Replay {
  total: Row;
  byKind: Partial<Record<Kind | 'left alone', Row>>;
}

export async function replay(root: string, exclude: string[] = [], since = 0): Promise<Replay> {
  const row = (): Row => ({ results: 0, shortened: 0, characters: 0, after: 0 });
  const out: Replay = { total: row(), byKind: {} };
  const seen = new Set<string>();
  for (const file of await findTranscripts(root, exclude)) {
    if (statSync(file).mtimeMs < since) continue;
    const calls = new Map<string, Kind | null>();
    for await (const line of createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity })) {
      let entry: any;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      const content = entry?.message?.content;
      if (!Array.isArray(content) || (since && Date.parse(entry.timestamp) < since)) continue;
      for (const block of content) {
        if (block?.type === 'tool_use') {
          const command = block.input?.command;
          if (block.name === 'Bash' || block.name === 'PowerShell') calls.set(block.id, typeof command === 'string' ? filterableCategory(command) : null);
          else calls.set(block.id, block.name === 'Grep' && block.input?.output_mode === 'content' ? 'search' : null);
        } else if (block?.type === 'tool_result' && !seen.has(block.tool_use_id)) {
          seen.add(block.tool_use_id);
          const parts = Array.isArray(block.content) ? block.content : [{ text: block.content }];
          const text = parts.map((p: any) => (typeof p?.text === 'string' ? p.text : '')).join('');
          const kind = calls.get(block.tool_use_id) ?? null;
          // the hook cannot replace a failed command, so those count as left alone
          const eligible = kind && !block.is_error && !text.startsWith('[aion:') && !holdsSecret(text) ? compress(kind, text) : null;
          const target = (out.byKind[kind ?? 'left alone'] ??= row());
          for (const r of [out.total, target]) {
            r.results++;
            r.characters += text.length;
            r.after += eligible ? eligible.text.length : text.length;
            if (eligible) r.shortened++;
          }
        }
      }
    }
  }
  return out;
}
