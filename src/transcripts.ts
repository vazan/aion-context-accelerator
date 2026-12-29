/** Reads Claude Code session transcripts (an undocumented JSONL format) into numbers. Read only. */
import { createReadStream } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { categoryOf, type Category } from './classify.ts';
import { modelFamily } from './pricing.ts';

export interface Request {
  family: string;
  time: number;
  input: number;
  write5m: number;
  write1h: number;
  read: number;
  output: number;
  afterCompaction: boolean;
  /** Already counted in an earlier file. Kept so the next request still has its predecessor. */
  repeated: boolean;
}

export interface ToolResult {
  category: Category;
  characters: number;
  time: number;
  failed: boolean;
}

export interface Session {
  subagent: boolean;
  requests: Request[];
  results: ToolResult[];
}

export interface Loaded {
  sessions: Session[];
  files: number;
  unreadableFiles: number;
  badLines: number;
  versions: string[];
}

export async function findTranscripts(root: string, exclude: string[] = [], onUnreadable: () => void = () => {}): Promise<string[]> {
  const found: string[] = [];
  const walk = async (dir: string, top: boolean): Promise<void> => {
    const entries = await readdir(dir, { withFileTypes: true }).catch((error: unknown) => {
      if (top) throw error;
      onUnreadable();
      return [];
    });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!top || !exclude.some((part) => entry.name.includes(part))) await walk(full, false);
      } else if (entry.isFile() && entry.name.endsWith('.jsonl')) found.push(full);
    }
  };
  await walk(root, true);
  return found.sort();
}

const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

function textLength(content: unknown): number {
  if (typeof content === 'string') return content.length;
  if (!Array.isArray(content)) return 0;
  return content.reduce((sum: number, block) => sum + (typeof block?.text === 'string' ? block.text.length : 0), 0);
}

/** A resumed or forked session repeats earlier entries in a new file, so ids are counted once across all files. */
export async function load(files: string[]): Promise<Loaded> {
  const seenRequests = new Set<string>();
  const seenResults = new Set<string>();
  const versions = new Set<string>();
  const loaded: Loaded = { sessions: [], files: files.length, unreadableFiles: 0, badLines: 0, versions: [] };

  for (const file of files) {
    const requests = new Map<string, Request>();
    const results: ToolResult[] = [];
    const calls = new Map<string, Category>();
    let compacted = false;
    try {
      const lines = createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity });
      for await (const line of lines) {
        if (!line.trim()) continue;
        let entry: any;
        try {
          entry = JSON.parse(line);
        } catch {
          loaded.badLines++;
          continue;
        }
        if (/^\d+\.\d+\.\d+$/.test(entry?.version)) versions.add(entry.version);
        if (entry?.subtype === 'compact_boundary') compacted = true;
        const message = entry?.message;
        if (!message) continue;
        const time = Date.parse(entry.timestamp) || 0;

        const usage = message.usage;
        if (usage && typeof message.id === 'string') {
          const family = modelFamily(message.model);
          const writes = count(usage.cache_creation_input_tokens);
          const write1h = Math.min(writes, count(usage.cache_creation?.ephemeral_1h_input_tokens));
          const request: Request = {
            family,
            time: requests.get(message.id)?.time ?? time,
            input: count(usage.input_tokens),
            write5m: writes - write1h,
            write1h,
            read: count(usage.cache_read_input_tokens),
            output: count(usage.output_tokens),
            afterCompaction: requests.get(message.id)?.afterCompaction ?? compacted,
            repeated: seenRequests.has(message.id),
          };
          // later lines of a streamed message carry the final counts; all-zero entries are client placeholders
          if (request.input + writes + request.read + request.output > 0) {
            requests.set(message.id, request);
            compacted = false;
          }
        }

        if (!Array.isArray(message.content)) continue;
        for (const block of message.content) {
          if (block?.type === 'tool_use' && typeof block.id === 'string') {
            calls.set(block.id, categoryOf(String(block.name), block.input));
          } else if (block?.type === 'tool_result' && typeof block.tool_use_id === 'string' && !seenResults.has(block.tool_use_id)) {
            seenResults.add(block.tool_use_id);
            results.push({
              category: calls.get(block.tool_use_id) ?? 'other tool',
              characters: textLength(block.content),
              time,
              failed: block.is_error === true,
            });
          }
        }
      }
    } catch {
      loaded.unreadableFiles++;
      continue;
    }
    for (const id of requests.keys()) seenRequests.add(id);
    if (results.length || [...requests.values()].some((r) => !r.repeated)) {
      loaded.sessions.push({ subagent: file.split(path.sep).includes('subagents'), requests: [...requests.values()], results });
    }
  }
  loaded.versions = [...versions].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return loaded;
}
