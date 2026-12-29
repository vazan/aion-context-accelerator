import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { analyze } from '../src/analyze.ts';
import { shellCategory } from '../src/classify.ts';
import { modelFamily, priceFor } from '../src/pricing.ts';
import { render } from '../src/render.ts';
import { findTranscripts, load } from '../src/transcripts.ts';

const SECRET = 'CANARY-do-not-print';
const at = (minute: number): string => new Date(Date.UTC(2026, 11, 1, 0, minute)).toISOString();

const request = (id: string, minute: number, usage: object, extra: object = {}): object => ({
  timestamp: at(minute),
  version: '2.1.358',
  message: { id, role: 'assistant', model: 'claude-sonnet-5-6', usage, content: [], ...extra },
});

let root: string;

before(() => {
  root = mkdtempSync(path.join(tmpdir(), 'aion report é '));
  const project = path.join(root, `project-${SECRET}`);
  mkdirSync(path.join(project, 'session', 'subagents'), { recursive: true });

  const call = request('m1', 0, { cache_creation_input_tokens: 100_000, output_tokens: 1 }, {
    content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: `cd /x && git log ${SECRET}` } }],
  });
  const final = request('m1', 0, { cache_creation_input_tokens: 100_000, output_tokens: 1000 });
  const result = { timestamp: at(1), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: SECRET, is_error: true }] } };
  const placeholder = request('m0', 1, { input_tokens: 0, output_tokens: 0 }, { model: '<synthetic>' });
  // 30 minutes idle, then the whole context is written again
  const rewrite = request('m2', 31, { cache_creation_input_tokens: 110_000, output_tokens: 10 });
  const lines = [call, final, result, placeholder, rewrite].map((l) => JSON.stringify(l));
  writeFileSync(path.join(project, 'session.jsonl'), [...lines, '{not json', ''].join('\r\n'));
  // a resumed copy repeats ids and must not count twice
  writeFileSync(path.join(project, 'resumed.jsonl'), [call, final, result].map((l) => JSON.stringify(l)).join('\n'));
  writeFileSync(
    path.join(project, 'session', 'subagents', 'agent.jsonl'),
    JSON.stringify(request('s1', 5, { input_tokens: 10, cache_read_input_tokens: 1_000_000 }, { model: `claude-${SECRET}` })),
  );
});

after(() => rmSync(root, { recursive: true, force: true }));

const report = async (since = 0) => analyze(await load(await findTranscripts(root)), since);

describe('report', () => {
  it('counts each request once, with the final streamed usage', async () => {
    const r = await report();
    assert.equal(r.requests, 3);
    assert.equal(r.tokens.output, 1010);
    assert.equal(r.tokens.write5m, 210_000);
    assert.equal(r.badLines, 1);
    assert.equal(r.sessions, 2); // each file owns at least one request after repeats are dropped
    assert.equal(r.subagentRuns, 1);
  });

  it('prices known models and says which requests it could not price', async () => {
    const r = await report();
    assert.equal(r.unpricedRequests, 1);
    assert.equal(r.costUsd.total.toFixed(4), ((210_000 * 2.5 + 1010 * 10) / 1e6).toFixed(4));
  });

  it('splits subagents and attributes a rewrite to idle time', async () => {
    const r = await report();
    assert.equal(r.byKind.subagent?.count, 1);
    assert.equal(r.byKind.main?.count, 2);
    assert.deepEqual(Object.keys(r.cacheRewrites), ['main: idle 5 to 60 minutes']);
  });

  it('classifies tool results and records failures', async () => {
    assert.deepEqual((await report()).toolResults, { git: { count: 1, characters: SECRET.length, failed: 1 } });
  });

  it('honours the period', async () => {
    const r = await report(Date.parse(at(20)));
    assert.equal(r.requests, 1);
    assert.deepEqual(r.toolResults, {});
  });

  it('never prints paths, commands, content or unknown model names', async () => {
    const r = await report();
    for (const output of [render(r), JSON.stringify(r)]) {
      assert.ok(!output.includes(SECRET), output);
      assert.ok(!output.includes(root));
    }
  });

  it('skips excluded project folders', async () => {
    assert.equal((await findTranscripts(root, ['project-'])).length, 0);
  });
});

describe('rules', () => {
  it('classifies shell commands', () => {
    assert.equal(shellCategory('git -C /r diff HEAD'), 'git diff/show');
    assert.equal(shellCategory('FOO=1 pnpm run test'), 'test');
    assert.equal(shellCategory('cat > a.txt <<EOF'), 'other shell');
    assert.equal(shellCategory('Get-Content a.txt'), 'shell file read');
  });

  it('normalizes model names and tiers Haiku 5.5', () => {
    assert.equal(modelFamily('claude-opus-5-6-20260101[1m]'), 'opus-5-6');
    assert.equal(modelFamily('<synthetic>'), 'other');
    assert.equal(priceFor('haiku-5-5', 100_000)?.input, 0.1);
    assert.equal(priceFor('haiku-5-5', 100_001)?.input, 0.5);
  });
});

describe('command line', () => {
  const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

  it('prints JSON for a folder', () => {
    const out = execFileSync(process.execPath, [cli, '--dir', root, '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    assert.equal(JSON.parse(out).requests, 3);
  });

  it('fails clearly on a missing folder or bad option', () => {
    assert.equal(run('--dir', path.join(root, 'absent')).status, 1);
    assert.equal(run('--since', 'soon').status, 2);
    assert.equal(run('--nope').status, 2);
  });
});
