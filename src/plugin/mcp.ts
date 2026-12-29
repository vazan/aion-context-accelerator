/** A minimal MCP stdio server: newline-delimited JSON-RPC, two read-only tools, no network. */
import { createInterface } from 'node:readline';
import { projectId, Store } from '../storage/store.ts';

const MAXIMUM_CHARACTERS = 20_000;
const project = projectId(process.env.AION_PROJECT_DIR || process.env.CLAUDE_PROJECT_DIR || process.cwd());

const TOOLS = [
  {
    name: 'aion_recall',
    description: 'Return the original of a command output that was shortened. Use the handle from the "[aion: ...]" line.',
    inputSchema: {
      type: 'object',
      properties: {
        handle: { type: 'string' },
        from_line: { type: 'integer', minimum: 1 },
        to_line: { type: 'integer', minimum: 1 },
        contains: { type: 'string', description: 'only lines containing this text' },
        from_char: { type: 'integer', minimum: 0, description: 'read from this character offset, for very long lines' },
      },
      required: ['handle'],
    },
  },
  {
    name: 'aion_search',
    description: 'Find text in the stored originals of this project. Returns handles and matching lines.',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  },
  {
    name: 'aion_stats',
    description: 'How many outputs were shortened in this project and by how many characters.',
    inputSchema: { type: 'object', properties: {} },
  },
];

function recall(store: Store, args: Record<string, unknown>): { text: string; isError?: boolean } {
  const original = typeof args.handle === 'string' ? store.read(project, args.handle) : undefined;
  if (original === undefined) return { text: 'No such output for this project, or it has expired.', isError: true };
  store.audit('recall', args.handle as string);
  if (Number.isInteger(args.from_char)) {
    const start = Math.max(0, args.from_char as number);
    const end = Math.min(original.length, start + MAXIMUM_CHARACTERS);
    const more = end < original.length ? `\n[aion: ${original.length - end} characters left; ask again with from_char=${end}]` : '';
    return { text: original.slice(start, end) + more };
  }
  const lines = original.split('\n');
  const from = Number.isInteger(args.from_line) ? Math.max(1, args.from_line as number) : 1;
  const to = Number.isInteger(args.to_line) ? Math.min(lines.length, args.to_line as number) : lines.length;
  const wanted = typeof args.contains === 'string' ? args.contains : '';
  let out = '';
  for (let i = from; i <= to; i++) {
    const line = lines[i - 1]!;
    if (wanted && !line.includes(wanted)) continue;
    const next = `${i}: ${line}\n`;
    if (!out && next.length > MAXIMUM_CHARACTERS) {
      const at = lines.slice(0, i - 1).reduce((n, l) => n + l.length + 1, 0);
      return { text: `[aion: line ${i} is too long; ask again with from_char=${at}]` };
    }
    if (out.length + next.length > MAXIMUM_CHARACTERS) return { text: `${out}[aion: stopped at line ${i - 1} of ${lines.length}; ask again with from_line=${i}]` };
    out += next;
  }
  return { text: out || 'No matching lines.' };
}

function search(store: Store, query: unknown): { text: string; isError?: boolean } {
  if (typeof query !== 'string' || !query) return { text: 'Give a text to look for.', isError: true };
  store.audit('search', String(query.length));
  const found = store.search(project, query).map(({ handle, tool, text }) => {
    const hits = text.split('\n').flatMap((line, i) => (line.includes(query) ? [`  ${i + 1}: ${line.slice(0, 300)}`] : []));
    return [`handle=${handle} ${tool}, ${hits.length} matching line(s)`, ...hits.slice(0, 5)].join('\n');
  });
  return { text: found.join('\n').slice(0, MAXIMUM_CHARACTERS) || 'Nothing found.' };
}

function call(name: unknown, args: Record<string, unknown>): { text: string; isError?: boolean } {
  const store = new Store();
  try {
    if (name === 'aion_recall') return recall(store, args);
    if (name === 'aion_search') return search(store, args.query);
    if (name === 'aion_stats') return { text: JSON.stringify(store.totals(project)) };
    return { text: 'Unknown tool.', isError: true };
  } finally {
    store.close();
  }
}

function answer(method: string, params: any): object | undefined {
  if (method === 'initialize') {
    return { protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'aion-context', version: '0.5.0' } };
  }
  if (method === 'ping') return {};
  if (method === 'tools/list') return { tools: TOOLS };
  if (method === 'tools/call') {
    let result;
    try {
      result = call(params?.name, params?.arguments ?? {});
    } catch {
      result = { text: 'The local store could not be read.', isError: true };
    }
    return { content: [{ type: 'text', text: result.text }], isError: result.isError ?? false };
  }
  return undefined;
}

for await (const line of createInterface({ input: process.stdin })) {
  let message: any;
  try {
    message = JSON.parse(line);
  } catch {
    continue;
  }
  if (message?.id === undefined) continue; // notifications need no reply
  const result = answer(message.method, message.params);
  const reply = result ? { result } : { error: { code: -32601, message: 'Method not found' } };
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: message.id, ...reply })}\n`);
}
