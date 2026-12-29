// Aggregate-only analysis of file reads in Claude Code transcripts.
// Paths and lines are hashed or compared in memory; only counts, sizes and fixed labels are printed.
// usage: node reads.mjs <projects dir> [exclude substring ...]
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const [root, ...excluded] = process.argv.slice(2);
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.jsonl') ? [path.join(d, e.name)] : []);
const files = readdirSync(root, { withFileTypes: true })
  .filter((e) => e.isDirectory() && !excluded.some((x) => e.name.includes(x)))
  .flatMap((p) => walk(path.join(root, p.name)));

const RUN = 8; // consecutive already-seen lines before they count as replaceable
const SHELL_READ = /^\s*(cd\s+("[^"]*"|'[^']*'|\S+)\s*(&&|;)\s*)*(cat(?!\s*>)|head|tail|sed\s+-n|awk|less|type|Get-Content|gc)\b/i;
const kindOf = (p) => {
  const x = path.extname(p).toLowerCase();
  if (/^\.(ts|tsx|js|jsx|mjs|cjs|py|rs|go|java|kt|c|h|cpp|hpp|cs|swift|rb|php|lua|luau|sh|ps1|sql|asm|css|html|vue|svelte)$/.test(x)) return 'code';
  if (/^\.(md|mdx|txt|rst)$/.test(x)) return 'docs';
  if (/^\.(json|jsonl|yaml|yml|toml|xml|csv|lock)$/.test(x)) return 'data';
  if (/^\.(log|out|output)$/.test(x)) return 'log';
  return 'other';
};
// lines without the line-number prefix that Read and grep add
const linesOf = (text) => text.split('\n').map((l) => l.replace(/^\s*\d+(\t|→|:)/, '').trimEnd());

const add = (o, k, chars) => { const t = (o[k] ??= { calls: 0, chars: 0 }); t.calls++; t.chars += chars; };
const size = {}, range = {}, kind = {}, later = {}, samePath = {};
const redundant = { fromEarlierResults: 0, readChars: 0, carried: 0 };
let carriedAll = 0;
const carried = { allReads: 0, reads8k: 0, reads8kNeverEdited: 0 };
const seenResult = new Set(), seenUsage = new Set();

for (const file of files) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { continue; }
  const entries = [];
  for (const line of text.split('\n')) { if (line) try { entries.push(JSON.parse(line)); } catch { /* partial line */ } }
  // files changed by Edit or Write anywhere later in this transcript
  const edits = new Map(); // path -> last entry index that edits it
  entries.forEach((e, i) => {
    for (const b of Array.isArray(e.message?.content) ? e.message.content : []) {
      if (b.type === 'tool_use' && /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(b.name)) edits.set(path.resolve(String(b.input?.file_path ?? b.input?.notebook_path ?? '')), i);
    }
  });
  const calls = new Map();
  let seenLines = new Set(), readPaths = new Set(), liveRedundant = 0, liveAll = 0;
  let live = { allReads: 0, reads8k: 0, reads8kNeverEdited: 0 };
  entries.forEach((e, i) => {
    if (e.isCompactSummary || e.subtype === 'compact_boundary') { seenLines = new Set(); readPaths = new Set(); liveRedundant = 0; liveAll = 0; live = { allReads: 0, reads8k: 0, reads8kNeverEdited: 0 }; }
    const m = e.message;
    if (!m) return;
    if (m.usage && m.id && !seenUsage.has(m.id)) { seenUsage.add(m.id); redundant.carried += liveRedundant; carriedAll += liveAll; for (const k in live) carried[k] += live[k]; }
    const blocks = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : (m.content ?? []);
    for (const b of blocks) {
      if (b.type === 'text') liveAll += b.text.length;
      if (b.type === 'tool_use') {
        calls.set(b.id, b);
        liveAll += JSON.stringify(b.input ?? {}).length;
        // text the model wrote is already in context
        for (const k of ['content', 'new_string']) if (typeof b.input?.[k] === 'string') for (const l of linesOf(b.input[k])) seenLines.add(l);
      }
      if (b.type !== 'tool_result') continue;
      const body = typeof b.content === 'string' ? b.content : (b.content ?? []).map((x) => x.text ?? '').join('');
      liveAll += body.length;
      const call = calls.get(b.tool_use_id);
      const isRead = call?.name === 'Read';
      const isShell = (call?.name === 'Bash' || call?.name === 'PowerShell') && SHELL_READ.test(call.input?.command ?? '');
      const lines = linesOf(body);
      if ((isRead || isShell) && !b.is_error && !seenResult.has(b.tool_use_id)) {
        seenResult.add(b.tool_use_id);
        const via = isRead ? 'Read' : 'shell';
        const n = body.length;
        add(size, `${via} ${n < 2000 ? '<2k' : n < 8000 ? '2-8k' : n < 20000 ? '8-20k' : '>=20k'}`, n);
        // runs of lines the context already holds
        let run = 0, runChars = 0, dup = 0;
        const flush = () => { if (run >= RUN) dup += runChars; run = 0; runChars = 0; };
        for (const l of lines) { if (seenLines.has(l)) { run++; runChars += l.length + 1; } else flush(); }
        flush();
        redundant.readChars += n;
        live.allReads += n;
        if (n >= 8000) {
          live.reads8k += n;
          const edited = isRead && (edits.get(path.resolve(String(call.input?.file_path ?? ''))) ?? -1) > i;
          if (!edited) live.reads8kNeverEdited += n;
        }
        redundant.fromEarlierResults += dup;
        liveRedundant += dup;
        if (isRead) {
          const p = path.resolve(String(call.input?.file_path ?? ''));
          add(range, call.input?.offset || call.input?.limit ? 'ranged' : 'whole file', n);
          add(kind, kindOf(p), n);
          add(later, (edits.get(p) ?? -1) > i ? 'edited later' : 'never edited after this read', n);
          add(samePath, readPaths.has(p) ? 'path already read in this context' : 'first read of path', n);
          readPaths.add(p);
        }
      }
      for (const l of lines) seenLines.add(l);
    }
  });
}

const pct = (a, b) => (b ? +((100 * a) / b).toFixed(1) : 0);
const table = (o) => { const all = Object.values(o).reduce((a, x) => a + x.chars, 0); return Object.fromEntries(Object.entries(o).sort().map(([k, v]) => [k, { calls: v.calls, share: pct(v.chars, all) }])); };
console.log(JSON.stringify({
  transcripts: files.length,
  fileReadChars: redundant.readChars,
  size: table(size),
  readRange: table(range),
  readKind: table(kind),
  readFollowedByEdit: table(later),
  readSamePath: table(samePath),
  redundantRunsShareOfFileReadChars: pct(redundant.fromEarlierResults, redundant.readChars),
  shareOfCarriedContext: Object.fromEntries(Object.entries(carried).map(([k, v]) => [k, pct(v, carriedAll)])),
  redundantRunsShareOfCarriedContext: pct(redundant.carried, carriedAll),
}, null, 1));
