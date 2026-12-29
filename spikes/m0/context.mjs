// Aggregate-only analysis of context length and cost in Claude Code transcripts. Prints numbers only.
// usage: node context.mjs <projects dir> [exclude substring ...]
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const [root, ...excluded] = process.argv.slice(2);
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.jsonl') ? [path.join(d, e.name)] : []);
const files = readdirSync(root, { withFileTypes: true })
  .filter((e) => e.isDirectory() && !excluded.some((x) => e.name.includes(x)))
  .flatMap((p) => walk(path.join(root, p.name)));

// List prices per million tokens [input, write5m, write1h, read, output], docs as of 2026-12-29.
const PRICE = {
  'opus-5-6': [4, 5, 8, 0.2, 20], 'sonnet-5-6': [2, 2.5, 4, 0.1, 10], 'sonnet-5-5': [2, 2.5, 4, 0.1, 10],
  'sonnet-5': [2, 2.5, 4, 0.2, 10], 'haiku-5-5': [0.1, 0.125, 0.2, 0.01, 0.5],
};
const family = (m) => String(m).replace(/^claude-/, '').replace(/-\d{8}$/, '');

// Claude Code 2.1.334 changed the default auto-compact window on 1M models to about 400k.
const atLeast = (v, min) => { const a = String(v ?? '0').split('.').map(Number); for (let i = 0; i < 3; i++) if ((a[i] || 0) !== min[i]) return (a[i] || 0) > min[i]; return true; };

const seen = new Set();
const sessions = [];
for (const file of files) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { continue; }
  const requests = new Map();
  let compacted = false;
  for (const line of text.split('\n')) {
    if (!line) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e.subtype === 'compact_boundary') compacted = true;
    const m = e.message;
    if (!m?.usage || !m.id || seen.has(m.id) || !PRICE[family(m.model)]) continue;
    const u = m.usage;
    const prior = requests.get(m.id);
    const w = u.cache_creation_input_tokens ?? 0;
    const w1 = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
    requests.set(m.id, {
      p: PRICE[family(m.model)], input: u.input_tokens ?? 0, w5: w - w1, w1, read: u.cache_read_input_tokens ?? 0,
      output: u.output_tokens ?? 0, time: prior?.time ?? Date.parse(e.timestamp), compacted: prior?.compacted ?? compacted,
      current: atLeast(e.version, [2, 1, 334]),
    });
    compacted = false;
  }
  for (const id of requests.keys()) seen.add(id);
  // CURRENT_ONLY=1 keeps only requests made by 2.1.334 or later
  const kept = [...requests.values()].filter((q) => !process.env.CURRENT_ONLY || q.current);
  if (kept.length) sessions.push({ sub: file.includes(`${path.sep}subagents${path.sep}`), r: kept });
}

const context = (q) => q.input + q.w5 + q.w1 + q.read;
const cost = (q) => (q.input * q.p[0] + q.w5 * q.p[1] + q.w1 * q.p[2] + q.read * q.p[3] + q.output * q.p[4]) / 1e6;
const all = sessions.flatMap((s) => s.r);
const total = all.reduce((a, q) => a + cost(q), 0);
const pct = (a, b = total) => +((100 * a) / b).toFixed(1);
const quantile = (xs, f) => [...xs].sort((a, b) => a - b)[Math.floor(f * (xs.length - 1))] ?? 0;
const bucket = (o, k, c) => { const t = (o[k] ??= { n: 0, cost: 0 }); t.n++; t.cost += c; };
const show = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { n: v.n, costShare: pct(v.cost) }]));

const bySize = {}, byLength = {}, byKind = {}, rewrites = {};
let baseTokens = 0, contextTokens = 0, baseCost = 0;
for (const s of sessions) {
  const base = context(s.r[0]);
  const sessionCost = s.r.reduce((a, q) => a + cost(q), 0);
  bucket(byLength, s.r.length < 10 ? 'a <10 requests' : s.r.length < 30 ? 'b 10-29' : s.r.length < 100 ? 'c 30-99' : s.r.length < 300 ? 'd 100-299' : 'e 300+', sessionCost);
  bucket(byKind, s.sub ? 'subagent' : 'main session', sessionCost);
  s.r.forEach((q, i) => {
    const c = context(q);
    bucket(bySize, c < 50e3 ? 'a <50k' : c < 100e3 ? 'b 50-100k' : c < 200e3 ? 'c 100-200k' : c < 400e3 ? 'd 200-400k' : 'e 400k+', cost(q));
    contextTokens += c;
    baseTokens += Math.min(base, c);
    baseCost += (Math.min(base, q.read) * q.p[3]) / 1e6;
    // a large cache write on a long context means the prefix was paid for again
    const writes = q.w5 + q.w1;
    if (i > 0 && c > 50e3 && writes > 0.5 * c) {
      const gap = (q.time - s.r[i - 1].time) / 60000;
      const why = q.compacted ? 'after compaction' : gap > 60 ? 'idle over 1 h' : gap > 5 ? 'idle 5-60 min' : 'under 5 min apart';
      bucket(rewrites, `${s.sub ? 'subagent' : 'main'}, ${s.r[i - 1].w1 ? '1h cache' : s.r[i - 1].w5 ? '5m cache' : 'read only'}, ${why}`, (q.w5 * q.p[1] + q.w1 * q.p[2]) / 1e6);
    }
  });
}

// What if context had been compacted whenever it passed `cap`?  Optimistic: assumes no rework afterwards.
const SUMMARY = 8000;
function simulate(cap, rework = 0) {
  let saved = 0, extra = 0, events = 0;
  for (const s of sessions) {
    const base = context(s.r[0]);
    let cut = 0, previous = base;
    for (const q of s.r) {
      const c = context(q);
      if (q.compacted || c < previous * 0.6) cut = 0; // the real session shrank here
      previous = c;
      if (c - cut > cap && c > base + SUMMARY) {
        events++;
        // one summarising request, then the shortened context written to cache again
        extra += (cap * q.p[3] + SUMMARY * q.p[4] + (base + SUMMARY) * q.p[2]) / 1e6;
        // rework: tokens read back in afterwards, over five extra requests
        if (rework) extra += (rework * q.p[2] + 5 * (base + SUMMARY + rework) * q.p[3] + 5000 * q.p[4]) / 1e6;
        cut = c - (base + SUMMARY + rework);
      }
      saved += (Math.min(cut, q.read) * q.p[3]) / 1e6;
    }
  }
  return { compactionsAdded: events, netSavingShare: pct(saved - extra) };
}

const era = (flag) => { const r = all.filter((q) => q.current === flag); const c = r.reduce((a, q) => a + cost(q), 0); const over = r.filter((q) => context(q) > 400e3); return { requests: r.length, costShare: pct(c), p90Context: quantile(r.map(context), 0.9), costShareOver400kWithinEra: pct(over.reduce((a, q) => a + cost(q), 0), c || 1) }; };

// Subagents on the 1 h cache instead of 5 min: dearer writes, fewer rewrites after 5-60 min of idle.
function subagentOneHour() {
  let delta = 0;
  for (const s of sessions.filter((x) => x.sub)) s.r.forEach((q, i) => {
    const gap = i ? (q.time - s.r[i - 1].time) / 60000 : 0;
    let w = q.w5;
    if (i && gap > 5 && gap <= 60 && s.r[i - 1].w1 === 0) {
      const reused = Math.max(0, Math.min(w, context(s.r[i - 1]) - q.read));
      w -= reused;
      delta += (reused * (q.p[3] - q.p[1])) / 1e6;
    }
    delta += (w * (q.p[2] - q.p[1])) / 1e6;
  });
  return { netSavingShare: pct(-delta) };
}

console.log(JSON.stringify({
  subagentsOnOneHourCache: subagentOneHour(),
  before2_1_334: era(false),
  from2_1_334: era(true),
  sessions: sessions.length,
  requests: all.length,
  contextTokens: { p50: quantile(all.map(context), 0.5), p90: quantile(all.map(context), 0.9), max: quantile(all.map(context), 1) },
  firstRequestContext: {
    main: quantile(sessions.filter((s) => !s.sub).map((s) => context(s.r[0])), 0.5),
    subagent: quantile(sessions.filter((s) => s.sub).map((s) => context(s.r[0])), 0.5),
  },
  requestsPerSession: { p50: quantile(sessions.map((s) => s.r.length), 0.5), p90: quantile(sessions.map((s) => s.r.length), 0.9) },
  startingContextShareOfAllContextTokens: pct(baseTokens, contextTokens),
  startingContextCacheReadShareOfCost: pct(baseCost),
  costByContextSize: show(bySize),
  costBySessionLength: show(byLength),
  costByKind: show(byKind),
  largeRewrites: show(rewrites),
  compactEarlierWith50kRework: Object.fromEntries([150e3, 200e3, 300e3, 500e3].map((cap) => [`${cap / 1000}k`, simulate(cap, 50e3)])),
  compactEarlier: Object.fromEntries([100e3, 150e3, 200e3, 300e3, 500e3].map((cap) => [`${cap / 1000}k`, simulate(cap)])),
}, null, 1));
