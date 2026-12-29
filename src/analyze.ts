import { priceFor, PRICES_AS_OF } from './pricing.ts';
import type { Loaded, Request } from './transcripts.ts';

export interface Share {
  count: number;
  costUsd: number;
}

export interface Report {
  pricesAsOf: string;
  files: number;
  unreadableFiles: number;
  badLines: number;
  firstRequest: string | null;
  lastRequest: string | null;
  claudeCodeVersions: { oldest: string; newest: string } | null;
  sessions: number;
  subagentRuns: number;
  requests: number;
  unpricedRequests: number;
  models: Record<string, number>;
  tokens: { input: number; write5m: number; write1h: number; read: number; output: number };
  costUsd: { input: number; write5m: number; write1h: number; read: number; output: number; total: number };
  context: { p50: number; p90: number; max: number };
  startingContext: { main: number; subagent: number };
  byContextSize: Record<string, Share>;
  byKind: Record<string, Share>;
  cacheRewrites: Record<string, Share>;
  toolResults: Record<string, { count: number; characters: number; failed: number }>;
}

export const contextOf = (r: Request): number => r.input + r.write5m + r.write1h + r.read;

const quantile = (values: number[], q: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(q * (sorted.length - 1))] ?? 0;
};

const add = (into: Record<string, Share>, key: string, costUsd: number): void => {
  const share = (into[key] ??= { count: 0, costUsd: 0 });
  share.count++;
  share.costUsd += costUsd;
};

const SIZES: [number, string][] = [[50_000, 'under 50k'], [100_000, '50k to 100k'], [200_000, '100k to 200k'], [400_000, '200k to 400k'], [Infinity, '400k and over']];
export const SIZE_LABELS = SIZES.map(([, label]) => label);

/** `since` is an epoch in milliseconds; older requests and results are left out. */
export function analyze(loaded: Loaded, since = 0): Report {
  const report: Report = {
    pricesAsOf: PRICES_AS_OF,
    files: loaded.files,
    unreadableFiles: loaded.unreadableFiles,
    badLines: loaded.badLines,
    firstRequest: null,
    lastRequest: null,
    claudeCodeVersions: loaded.versions.length ? { oldest: loaded.versions[0]!, newest: loaded.versions.at(-1)! } : null,
    sessions: 0,
    subagentRuns: 0,
    requests: 0,
    unpricedRequests: 0,
    models: {},
    tokens: { input: 0, write5m: 0, write1h: 0, read: 0, output: 0 },
    costUsd: { input: 0, write5m: 0, write1h: 0, read: 0, output: 0, total: 0 },
    context: { p50: 0, p90: 0, max: 0 },
    startingContext: { main: 0, subagent: 0 },
    byContextSize: {},
    byKind: {},
    cacheRewrites: {},
    toolResults: {},
  };
  const contexts: number[] = [];
  const starts = { main: [] as number[], subagent: [] as number[] };
  let first = Infinity;
  let last = 0;

  for (const session of loaded.sessions) {
    for (const result of session.results) {
      if (result.time < since) continue;
      const row = (report.toolResults[result.category] ??= { count: 0, characters: 0, failed: 0 });
      row.count++;
      row.characters += result.characters;
      if (result.failed) row.failed++;
    }

    const kind = session.subagent ? 'subagent' : 'main';
    let previous: Request | undefined;
    let counted = false;
    for (const [index, r] of session.requests.entries()) {
      const before = previous;
      previous = r;
      if (r.repeated || r.time < since) continue;
      counted = true;
      const context = contextOf(r);
      contexts.push(context);
      // the starting context is that of a session's true first request, not the first one inside the period
      if (index === 0) starts[kind].push(context);
      if (r.time) {
        first = Math.min(first, r.time);
        last = Math.max(last, r.time);
      }
      report.requests++;
      report.models[r.family] = (report.models[r.family] ?? 0) + 1;
      for (const key of ['input', 'write5m', 'write1h', 'read', 'output'] as const) report.tokens[key] += r[key];

      const price = priceFor(r.family, context);
      let cost = 0;
      let writeCost = 0;
      if (price) {
        for (const key of ['input', 'write5m', 'write1h', 'read', 'output'] as const) {
          const usd = (r[key] * price[key]) / 1e6;
          report.costUsd[key] += usd;
          cost += usd;
        }
        writeCost = (r.write5m * price.write5m + r.write1h * price.write1h) / 1e6;
      } else report.unpricedRequests++;
      report.costUsd.total += cost;

      add(report.byContextSize, SIZES.find(([limit]) => context < limit)![1], cost);
      add(report.byKind, kind, cost);

      // writing most of a long context again means its cached copy was lost
      if (before && context > 50_000 && r.write5m + r.write1h > 0.5 * context) {
        const minutes = (r.time - before.time) / 60_000;
        const why = r.afterCompaction ? 'after compaction' : minutes > 60 ? 'idle over 1 hour' : minutes > 5 ? 'idle 5 to 60 minutes' : 'within 5 minutes';
        add(report.cacheRewrites, `${kind}: ${why}`, writeCost);
      }
    }
    if (counted) report[session.subagent ? 'subagentRuns' : 'sessions']++;
  }

  report.context = { p50: quantile(contexts, 0.5), p90: quantile(contexts, 0.9), max: contexts.reduce((a, b) => Math.max(a, b), 0) };
  report.startingContext = { main: quantile(starts.main, 0.5), subagent: quantile(starts.subagent, 0.5) };
  if (last) {
    report.firstRequest = new Date(first).toISOString().slice(0, 10);
    report.lastRequest = new Date(last).toISOString().slice(0, 10);
  }
  return report;
}
