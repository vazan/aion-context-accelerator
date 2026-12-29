/**
 * A/B benchmark with the Claude Code CLI: the same task with and without the plugin, answers checked.
 * Uses your Claude quota. Run "pnpm run bundle" first.
 *   node scripts/bench.mjs [--models haiku,sonnet] [--reps 3] [--tasks a,b] [--out file.json]
 */
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const plugin = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'release');
const { values } = parseArgs({
  options: { models: { type: 'string' }, reps: { type: 'string' }, tasks: { type: 'string' }, out: { type: 'string' } },
});
const models = (values.models ?? 'haiku').split(',');
const reps = Number(values.reps ?? 3);

const testFile = `const { test } = require('node:test');
const assert = require('node:assert');
for (let i = 0; i < 300; i++) {
  if (i === 217) test('invoice rounds half cents upward', () => assert.strictEqual(1004, 1005));
  else test('invoice line ' + i + ' adds up', () => {});
}
`;

function sources() {
  const files = {};
  for (const name of ['orders', 'billing', 'users', 'search', 'export', 'mailer']) {
    const lines = Array.from({ length: 30 }, (_, i) => `const ${name}${i} = config.get('${name}.option${i}', ${i});`);
    if (name === 'export') lines[22] = "const timeout = config.get('export.legacyTimeout', 9173);";
    files[`src/${name}.js`] = lines.join('\n');
  }
  return files;
}

const build = `for (let i = 1; i <= 240; i++) console.log('[' + String(Math.ceil(i / 2.4)).padStart(3) + '%] Building module ' + i);
console.log('warning: module 188 uses the retired API "openSync2"');
for (let i = 241; i <= 300; i++) console.log('[100%] Linking object ' + i);
console.log('Build finished');
`;

// each answer must contain every expected string
const TASKS = {
  'failing-test': {
    files: { 'invoice.test.js': testFile },
    prompt: 'Run exactly `node --test --test-reporter=spec invoice.test.js` with Bash. Reply with the name of the failing test.',
    expect: ['rounds half cents'],
  },
  'passing-suite': {
    files: { 'many.test.js': testFile.replace(/  if \(i === 217\).*\n  else /, '  ') },
    prompt: 'Run exactly `node --test --test-reporter=spec many.test.js` with Bash. Reply with the number of passing tests.',
    expect: ['300'],
  },
  'search-hidden-match': {
    files: sources(),
    prompt: 'Run exactly `grep -rn "config.get" src` with Bash. What default value does the option whose name contains "legacy" have? Reply with the number.',
    expect: ['9173'],
  },
  'build-warning': {
    files: { 'package.json': '{"scripts":{"build":"node build.js"}}', 'build.js': build },
    prompt: 'Run exactly `npm run build` with Bash. Reply with the name of the retired API it warns about.',
    expect: ['openSync2'],
  },
  'free-choice': {
    files: { 'package.json': '{"scripts":{"test":"node --test --test-reporter=spec"}}', 'invoice.test.js': testFile },
    prompt: 'The test suite of this project has a failure. Find it and reply with the name of the failing test.',
    expect: ['rounds half cents'],
  },
};

const selected = values.tasks ? values.tasks.split(',') : Object.keys(TASKS);
const work = mkdtempSync(path.join(tmpdir(), 'aion-bench-'));

function once(name, model, withPlugin, rep) {
  const task = TASKS[name];
  const dir = path.join(work, `${name}-${model}-${withPlugin}-${rep}`);
  for (const [file, content] of Object.entries(task.files)) {
    mkdirSync(path.dirname(path.join(dir, 'project', file)), { recursive: true });
    writeFileSync(path.join(dir, 'project', file), content);
  }
  const args = [
    '-p', '--model', model, '--setting-sources', 'project', '--output-format', 'stream-json', '--verbose', '--max-turns', '8',
    '--tools', 'Bash', '--allowedTools', 'Bash', 'mcp__plugin_aion-context_aion__aion_recall',
    ...(withPlugin ? ['--plugin-dir', plugin] : []),
  ];
  const env = { ...process.env, AION_DATA_DIR: path.join(dir, 'data'), ENABLE_CLAUDEAI_MCP_SERVERS: 'false', ENABLE_TOOL_SEARCH: 'false' };
  delete env.NODE_TEST_CONTEXT;
  return new Promise((resolve) => {
    const child = spawn('claude', args, { cwd: path.join(dir, 'project'), env, stdio: ['pipe', 'pipe', 'ignore'] });
    let out = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    const timer = setTimeout(() => child.kill(), 240_000);
    child.on('close', () => {
      clearTimeout(timer);
      const row = { task: name, model, plugin: withPlugin, rep, ok: false, correct: false, shortened: 0, recalls: 0, toolCharacters: 0 };
      for (const line of out.split('\n')) {
        let event;
        try {
          event = JSON.parse(line);
        } catch {
          continue;
        }
        for (const block of Array.isArray(event.message?.content) ? event.message.content : []) {
          if (block.type === 'tool_use' && block.name.endsWith('aion_recall')) row.recalls++;
          if (block.type === 'tool_result') {
            const text = typeof block.content === 'string' ? block.content : (block.content ?? []).map((c) => c.text ?? '').join('');
            row.toolCharacters += text.length;
            if (/^(Exit code \d+\n)?\[aion:/.test(text)) row.shortened++;
          }
        }
        if (event.type === 'result') {
          const usage = event.usage ?? {};
          row.ok = !event.is_error;
          row.correct = task.expect.every((part) => String(event.result).includes(part));
          row.input = (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0);
          row.output = usage.output_tokens ?? 0;
          row.cost = event.total_cost_usd ?? 0;
          row.turns = event.num_turns ?? 0;
        }
      }
      resolve(row);
    });
    child.stdin.end(task.prompt);
  });
}

const jobs = [];
for (const model of models) for (const name of selected) for (let rep = 0; rep < reps; rep++) for (const withPlugin of [false, true]) jobs.push([name, model, withPlugin, rep]);
const rows = [];
let next = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (next < jobs.length) rows.push(await once(...jobs[next++]));
  }),
);
rmSync(work, { recursive: true, force: true });
if (values.out) writeFileSync(values.out, `${JSON.stringify(rows, null, 2)}\n`);

const mean = (list, key) => list.reduce((sum, row) => sum + (row[key] ?? 0), 0) / list.length;
console.log('model   task                 plugin correct  tool-chars  input-tok  cost-usd  turns  short recall');
for (const model of models) {
  for (const name of [...selected, 'ALL']) {
    for (const withPlugin of [false, true]) {
      const list = rows.filter((r) => r.model === model && r.plugin === withPlugin && (name === 'ALL' || r.task === name) && r.ok);
      if (!list.length) continue;
      console.log(
        `${model.padEnd(7)} ${name.padEnd(20)} ${withPlugin ? 'on ' : 'off'}    ${list.filter((r) => r.correct).length}/${list.length}`.padEnd(48) +
          `${mean(list, 'toolCharacters').toFixed(0).padStart(11)}${mean(list, 'input').toFixed(0).padStart(11)}${mean(list, 'cost').toFixed(5).padStart(10)}` +
          `${mean(list, 'turns').toFixed(1).padStart(7)}${mean(list, 'shortened').toFixed(1).padStart(7)}${mean(list, 'recalls').toFixed(1).padStart(7)}`,
      );
    }
  }
}
console.log(`runs: ${rows.length}, failed to complete: ${rows.filter((r) => !r.ok).length}, total cost-usd: ${rows.reduce((s, r) => s + (r.cost ?? 0), 0).toFixed(3)}`);
