import { SIZE_LABELS, type Report, type Share } from './analyze.ts';

const tokens = (n: number): string => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}`);
const usd = (n: number): string => `$${n.toFixed(2)}`;
const percent = (part: number, whole: number): string => (whole ? `${((100 * part) / whole).toFixed(1)}%` : '-');

function table(head: string[], rows: string[][]): string {
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i]!.length)));
  const line = (cells: string[]): string => '  ' + cells.map((c, i) => (i === 0 ? c.padEnd(widths[i]!) : c.padStart(widths[i]!))).join('  ');
  return [line(head), ...rows.map(line)].join('\n');
}

export function render(report: Report): string {
  if (!report.requests) return `No requests found in ${report.files} transcript file(s).`;
  const total = report.costUsd.total;
  const shares = (title: string, data: Record<string, Share>, keys: string[]): string =>
    table([title, 'requests', 'cost', 'share'], keys.filter((k) => data[k]).map((k) => [k, String(data[k]!.count), usd(data[k]!.costUsd), percent(data[k]!.costUsd, total)]));
  const byCost = (data: Record<string, Share>): string[] => Object.keys(data).sort((a, b) => data[b]!.costUsd - data[a]!.costUsd);
  const characters = Object.values(report.toolResults).reduce((a, r) => a + r.characters, 0);
  const versions = report.claudeCodeVersions;

  const out = [
    `${report.sessions} sessions and ${report.subagentRuns} subagent runs, ${report.requests} requests, ${report.firstRequest} to ${report.lastRequest}` +
      (versions ? `, Claude Code ${versions.oldest} to ${versions.newest}` : ''),
    `Estimated ${usd(total)} at API list prices of ${report.pricesAsOf}. This is not what a subscription charges or counts.`,
    '',
    table(['Tokens', 'count', 'cost', 'share'], ([['uncached input', 'input'], ['cache write, 5 min', 'write5m'], ['cache write, 1 hour', 'write1h'], ['cache read', 'read'], ['output', 'output']] as const)
      .map(([label, key]) => [label, tokens(report.tokens[key]), usd(report.costUsd[key]), percent(report.costUsd[key], total)])),
    '',
    `Context per request: median ${tokens(report.context.p50)}, 90th percentile ${tokens(report.context.p90)}, largest ${tokens(report.context.max)}`,
    `Context at the first request (median): main ${tokens(report.startingContext.main)}, subagent ${tokens(report.startingContext.subagent)}`,
    '',
    shares('Context size', report.byContextSize, SIZE_LABELS),
    '',
    shares('Session type', report.byKind, byCost(report.byKind)),
  ];
  if (Object.keys(report.cacheRewrites).length) {
    out.push('', 'Long context written to cache again (cost is the write only)', shares('Where and why', report.cacheRewrites, byCost(report.cacheRewrites)));
  }
  if (characters) {
    out.push('', table(['Tool results', 'calls', 'failed', 'characters', 'share'], Object.entries(report.toolResults)
      .sort(([, a], [, b]) => b.characters - a.characters)
      .map(([name, r]) => [name, String(r.count), String(r.failed), tokens(r.characters), percent(r.characters, characters)])));
  }
  const notes = [
    report.unpricedRequests ? `${report.unpricedRequests} request(s) use a model with no price here and are left out of cost.` : '',
    report.unreadableFiles ? `${report.unreadableFiles} file(s) could not be read.` : '',
    report.badLines ? `${report.badLines} unreadable line(s) skipped.` : '',
  ].filter(Boolean);
  if (notes.length) out.push('', ...notes);
  return out.join('\n');
}
