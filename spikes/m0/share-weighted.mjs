// Aggregate-only analysis of Claude Code transcripts. Prints counts, sizes and fixed category names.
// Never prints message content, commands, paths or project names.
// usage: node share-weighted.mjs <projects dir> [exclude substring ...]
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const [root, ...excluded] = process.argv.slice(2);
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.jsonl') ? [path.join(d, e.name)] : []);
const projects = readdirSync(root, { withFileTypes: true })
  .filter((e) => e.isDirectory() && !excluded.some((x) => e.name.includes(x)));
const files = projects.flatMap((p) => walk(path.join(root, p.name)));

const FILTERABLE = new Set(['git', 'package', 'test', 'compiler', 'search', 'json']);
const FLOOR = 2000; // characters, about the 500-token saving floor

function shellClass(command) {
  const c = String(command).replace(/^\s*(cd\s+("[^"]*"|'[^']*'|\S+)\s*(&&|;)\s*)+/, '').replace(/^(\w+=\S+\s+)+/, '').trim();
  if (/^git\s+(-\S+\s+(\S+\s+)?)*(diff|show)\b/.test(c)) return 'git-diff';
  if (/^git\b/.test(c)) return 'git';
  if (/^(npx\s+)?(vitest|jest|pytest|playwright)\b|^(npm|pnpm|yarn)\s+(run\s+)?test|^(go|cargo|dotnet)\s+test|^python\S*\s+-m\s+(pytest|unittest)|^node\s+--test/.test(c)) return 'test';
  if (/^(npx\s+)?(tsc|eslint)\b|^(cargo\s+(build|check|clippy)|make|msbuild|gcc|g\+\+|clang|rustc|dotnet\s+build|cmake)\b|^(npm|pnpm|yarn)\s+(run\s+)?(build|lint|typecheck)/.test(c)) return 'compiler';
  if (/^(npm|pnpm|yarn|pip)\b/.test(c)) return 'package';
  if (/^(rg|grep|find|ls|tree|Get-ChildItem|Select-String|dir)\b/i.test(c)) return 'search';
  if (/^(cat|head|tail|sed|awk|less|type|Get-Content|gc)\b/i.test(c)) return 'file-read';
  return 'other-shell';
}

const category = (name, input) => {
  if (name === 'Bash' || name === 'PowerShell') return shellClass(input?.command ?? '');
  if (name === 'Grep' || name === 'Glob') return 'search';
  if (name === 'Read') return 'read';
  if (name === 'WebFetch' || name === 'WebSearch') return 'web';
  if (name?.startsWith('mcp__')) return 'mcp';
  return 'other-tool';
};

const seenUsage = new Set();
const seenResult = new Set();
const results = {}; // category -> {calls, chars, errorChars, eligibleChars, carried}
const usage = {}; // model family -> token totals
let carriedTotal = 0;
let sessions = 0;
let longSessions = 0;
let compactions = 0;
const repeat = { calls: 0, chars: 0 }; // identical result already in the same context
const bigReads = { calls: 0, chars: 0 }; // single file reads of 20k characters or more

for (const file of files) {
  const names = new Map();
  const live = {}; // characters currently in context, by category
  let liveTotal = 0;
  let requests = 0;
  const inContext = new Set();
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { continue; }
  for (const line of text.split('\n')) {
    if (!line) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e.isCompactSummary || e.subtype === 'compact_boundary') {
      if (e.subtype === 'compact_boundary') compactions++;
      for (const k of Object.keys(live)) delete live[k];
      liveTotal = 0;
      inContext.clear();
    }
    const m = e.message;
    if (!m) continue;
    if (m.usage && m.id && !seenUsage.has(m.id)) {
      seenUsage.add(m.id);
      requests++;
      const u = m.usage;
      const family = String(m.model).replace(/^claude-/, '').replace(/-\d{8}$/, '');
      const t = (usage[family] ??= { requests: 0, input: 0, w5: 0, w1: 0, read: 0, output: 0 });
      const w1 = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
      t.requests++;
      t.input += u.input_tokens ?? 0;
      t.w1 += w1;
      t.w5 += (u.cache_creation_input_tokens ?? 0) - w1;
      t.read += u.cache_read_input_tokens ?? 0;
      t.output += u.output_tokens ?? 0;
      // everything now in context is carried by this request
      for (const [k, v] of Object.entries(live)) if (results[k]) results[k].carried += v.eligible;
      carriedTotal += liveTotal;
    }
    const blocks = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : (m.content ?? []);
    for (const b of blocks) {
      let size = 0;
      if (b.type === 'tool_use') {
        names.set(b.id, [b.name, category(b.name, b.input)]);
        size = JSON.stringify(b.input ?? {}).length;
      } else if (b.type === 'text') size = b.text.length;
      else if (b.type === 'tool_result') {
        const body = typeof b.content === 'string' ? b.content : (b.content ?? []).map((x) => x.text ?? '').join('');
        size = body.length;
        const [, cat] = names.get(b.tool_use_id) ?? [null, 'other-tool'];
        const eligible = !b.is_error && size >= FLOOR && !body.startsWith('<persisted-output>')
          && (FILTERABLE.has(cat) || cat === 'mcp') ? size : 0;
        const r = (results[cat] ??= { calls: 0, chars: 0, errorChars: 0, eligibleChars: 0, carried: 0 });
        (live[cat] ??= { eligible: 0 }).eligible += eligible;
        if (!seenResult.has(b.tool_use_id)) {
          seenResult.add(b.tool_use_id);
          const h = createHash('sha256').update(body).digest('hex');
          if (size >= FLOOR && inContext.has(h)) { repeat.calls++; repeat.chars += size; }
          inContext.add(h);
          if ((cat === 'read' || cat === 'file-read') && size >= 20000) { bigReads.calls++; bigReads.chars += size; }
          r.calls++;
          r.chars += size;
          r.eligibleChars += eligible;
          if (b.is_error) r.errorChars += size;
        }
      }
      liveTotal += size;
    }
  }
  if (requests) sessions++;
  if (requests >= 30) longSessions++;
}

// List prices per million tokens [input, write5m, write1h, read, output], docs as of 2026-12-29.
const PRICE = {
  'opus-5-6': [4, 5, 8, 0.2, 20], 'opus-5-5': [4, 5, 8, 0.2, 20], 'opus-5': [5, 6.25, 10, 0.5, 25],
  'sonnet-5-6': [2, 2.5, 4, 0.1, 10], 'sonnet-5-5': [2, 2.5, 4, 0.1, 10], 'sonnet-5': [2, 2.5, 4, 0.2, 10],
  'fable-5-2': [8, 10, 16, 0.2, 40], 'fable-5-1': [10, 12.5, 20, 0.25, 50], 'haiku-5-5': [0.1, 0.125, 0.2, 0.01, 0.5],
  'opus-4-8': [5, 6.25, 10, 0.5, 25], 'sonnet-4-6': [3, 3.75, 6, 0.3, 15], 'haiku-4-5': [1, 1.25, 2, 0.1, 5],
};
const cost = { input: 0, w5: 0, w1: 0, read: 0, output: 0 };
const unpriced = [];
for (const [family, t] of Object.entries(usage)) {
  const p = PRICE[family];
  if (!p) { if (t.input + t.read + t.output) unpriced.push({ family, requests: t.requests }); continue; }
  ['input', 'w5', 'w1', 'read', 'output'].forEach((k, i) => { cost[k] += (t[k] * p[i]) / 1e6; });
}
const total = Object.values(cost).reduce((a, b) => a + b, 0);
const inputSide = total - cost.output;
const carriedEligible = Object.values(results).reduce((a, r) => a + r.carried, 0);
const sum = (k) => Object.values(results).reduce((a, r) => a + r[k], 0);
const pct = (a, b) => (b ? +((100 * a) / b).toFixed(1) : 0);

console.log(JSON.stringify({
  projects: projects.length, files: files.length, sessions, longSessions, compactions, usage, unpriced,
  costShare: Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, pct(v, total)])),
  results,
  repeatShareOfToolResultChars: pct(repeat.chars, sum('chars')), repeat,
  bigReadShareOfToolResultChars: pct(bigReads.chars, sum('chars')), bigReads,
  eligibleShareOfToolResultChars: pct(sum('eligibleChars'), sum('chars')),
  errorShareOfToolResultChars: pct(sum('errorChars'), sum('chars')),
  eligibleShareOfCarriedContext: pct(carriedEligible, carriedTotal),
  inputSideShareOfCost: pct(inputSide, total),
}, null, 1));
