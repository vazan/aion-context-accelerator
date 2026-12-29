import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { DEFAULTS, loadConfig } from '../src/policy/config.js';
import { modelFor } from '../src/policy/routing.js';
import { routed } from '../src/plugin/route.js';
import { estimate } from '../src/routing.js';

const temporary: string[] = [];
const folder = (config?: unknown): string => {
  const made = mkdtempSync(path.join(tmpdir(), 'aion-route-'));
  temporary.push(made);
  if (config !== undefined) writeFileSync(path.join(made, 'aion.config.json'), JSON.stringify(config));
  return made;
};
after(() => temporary.forEach((t) => rmSync(t, { recursive: true, force: true })));

const rules = { '*': 'sonnet', '*-reviewer': 'haiku', 'aion-security-*': 'opus' } as const;

describe('routing', () => {
  it('takes the most specific rule', () => {
    assert.equal(modelFor(rules, 'aion-reviewer'), 'haiku');
    assert.equal(modelFor(rules, 'aion-security-reviewer'), 'opus');
    assert.equal(modelFor(rules, 'Explore'), 'sonnet');
    assert.equal(modelFor({}, 'Explore'), undefined);
  });

  it('only fills in a missing model', () => {
    const config = { ...DEFAULTS, subagentModels: rules };
    const call = (input: Record<string, unknown>) => routed({ tool_name: 'Agent', tool_input: input }, config);
    assert.deepEqual(call({ subagent_type: 'aion-reviewer', prompt: 'p' }), { subagent_type: 'aion-reviewer', prompt: 'p', model: 'haiku' });
    assert.equal(call({ prompt: 'p' })!.model, 'sonnet');
    assert.equal(call({ subagent_type: 'aion-reviewer', model: 'opus' }), null);
    assert.equal(call({ subagent_type: 'fork' }), null);
    assert.equal(routed({ tool_name: 'Bash', tool_input: {} }, config), null);
    assert.equal(routed({ tool_name: 'Agent', tool_input: {} }, DEFAULTS), null);
  });

  it('cannot be set by a project, only turned off', () => {
    const user = folder({ subagentModels: { '*': 'sonnet' } });
    assert.deepEqual(loadConfig(user, folder({ subagentModels: { '*': 'haiku' } })).subagentModels, { '*': 'sonnet' });
    assert.deepEqual(loadConfig(user, folder({ subagentModels: {} })).subagentModels, {});
    assert.equal(loadConfig(folder({ subagentModels: { x: 'gpt' } }), folder()).enabled, false);
  });

  it('estimates from transcripts by agent type', async () => {
    const root = folder();
    const dir = path.join(root, 'p', 'session', 'subagents');
    mkdirSync(dir, { recursive: true });
    const line = { timestamp: new Date().toISOString(), message: { id: 'm1', model: 'claude-opus-5-6', usage: { input_tokens: 1_000_000, output_tokens: 0 } } };
    writeFileSync(path.join(dir, 'agent-a.jsonl'), JSON.stringify(line));
    writeFileSync(path.join(dir, 'agent-a.meta.json'), JSON.stringify({ agentType: 'aion-reviewer' }));
    const out = await estimate(root, { '*': 'sonnet' });
    assert.deepEqual([out.costUsd, out.routedUsd, out.subagentShare, out.types[0]!.type], [4, 2, 1, 'aion-reviewer']);
  });
});
