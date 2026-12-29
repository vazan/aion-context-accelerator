/**
 * What the routing rules would have cost on recorded sessions: the same tokens at the routed model's list
 * price. It says nothing about quality or about a cheaper model needing more turns.
 */
import { readFileSync, statSync } from 'node:fs';
import { modelFor, type Rules } from './policy/routing.ts';
import { priceFor } from './pricing.ts';
import { findTranscripts, load, type Request } from './transcripts.ts';

/** family used to price each routed model */
const FAMILY = { haiku: 'haiku-5-5', sonnet: 'sonnet-5-6', opus: 'opus-5-6', fable: 'fable-5-2' } as const;

export interface TypeRow {
  type: string;
  requests: number;
  costUsd: number;
  routedUsd: number;
  model: string | null;
}

export interface Estimate {
  costUsd: number;
  routedUsd: number;
  subagentShare: number;
  types: TypeRow[];
}

function cost(request: Request, family = request.family): number {
  const price = priceFor(family, request.input + request.write5m + request.write1h + request.read);
  if (!price) return 0;
  return (request.input * price.input + request.write5m * price.write5m + request.write1h * price.write1h + request.read * price.read + request.output * price.output) / 1_000_000;
}

export async function estimate(root: string, rules: Rules, exclude: string[] = [], since = 0): Promise<Estimate> {
  const rows = new Map<string, TypeRow>();
  const seen = new Set<string>();
  let costUsd = 0;
  let routedUsd = 0;
  let subagents = 0;
  for (const file of await findTranscripts(root, exclude)) {
    if (statSync(file).mtimeMs < since) continue;
    const { sessions } = await load([file]);
    for (const session of sessions) {
      let type = 'main';
      if (session.subagent) {
        type = 'unknown';
        try {
          const meta = JSON.parse(readFileSync(file.replace(/\.jsonl$/, '.meta.json'), 'utf8'));
          if (typeof meta.agentType === 'string') type = meta.agentType;
        } catch {
          // kept as unknown
        }
      }
      const model = session.subagent ? modelFor(rules, type) : undefined;
      for (const request of session.requests) {
        // resumed sessions repeat entries across files
        const key = [request.time, request.input, request.write5m, request.write1h, request.read, request.output].join();
        if (seen.has(key) || request.time < since) continue;
        seen.add(key);
        const actual = cost(request);
        const changed = model && priceFor(request.family, 0) ? cost(request, FAMILY[model]) : actual;
        const row = rows.get(type) ?? { type, requests: 0, costUsd: 0, routedUsd: 0, model: model ?? null };
        row.requests++;
        row.costUsd += actual;
        row.routedUsd += changed;
        rows.set(type, row);
        costUsd += actual;
        routedUsd += changed;
        if (session.subagent) subagents += actual;
      }
    }
  }
  return { costUsd, routedUsd, subagentShare: costUsd ? subagents / costUsd : 0, types: [...rows.values()].sort((a, b) => b.costUsd - a.costUsd) };
}
