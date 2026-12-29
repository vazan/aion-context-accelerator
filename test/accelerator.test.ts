import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { compress, filterableCategory } from '../src/filters/compress.js';
import { holdsSecret } from '../src/policy/secrets.js';
import { replacement } from '../src/plugin/replace.js';
import { projectId, RETENTION_DAYS, Store } from '../src/storage/store.js';

const temporary: string[] = [];
const folder = (): string => {
  const made = mkdtempSync(path.join(tmpdir(), 'aion é '));
  temporary.push(made);
  return made;
};
after(() => temporary.forEach((t) => rmSync(t, { recursive: true, force: true })));

const passing = Array.from({ length: 200 }, (_, i) => `  ✓ handles case number ${i} correctly`);
const testOutput = [...passing.slice(0, 100), '  ✗ rejects a bad token', '    AssertionError: values differ', '      expected: 401', '      actual: 200', '      at check (src/auth.ts:42:7)', ...passing.slice(100), 'Tests: 1 failed, 200 passed'].join('\r\n');

describe('filters', () => {
  it('keeps every problem line verbatim and in order', () => {
    const out = compress('test', testOutput)!;
    for (const line of ['  ✗ rejects a bad token\r', '    AssertionError: values differ\r', '      expected: 401\r', '      actual: 200\r', '      at check (src/auth.ts:42:7)\r', 'Tests: 1 failed, 200 passed']) {
      assert.ok(out.text.includes(line), line);
    }
    assert.ok(out.text.length < testOutput.length / 2);
    assert.match(out.text, /\[aion: 100 line\(s\) omitted\]/);
    assert.deepEqual(compress('test', testOutput), out);
  });

  it('limits matches per file and counts the rest', () => {
    const input = ['a.ts', 'C:\\x\\b.ts'].flatMap((f) => Array.from({ length: 60 }, (_, i) => `${f}:${i + 1}:const value = lookup(table, ${i});`)).join('\n');
    const out = compress('search', input)!;
    assert.equal(out.shownLines, 10);
    assert.match(out.text, /55 line\(s\) omitted/);
    assert.ok(out.text.includes('C:\\x\\b.ts:5:'));
  });

  it('leaves alone what is small, unrecognised or not clearly smaller', () => {
    assert.equal(compress('test', '✓ one'), null);
    assert.equal(compress('git', Array.from({ length: 200 }, (_, i) => `commit ${i} a change to the parser`).join('\n')), null);
    assert.equal(compress('test', `${testOutput}\u0000`), null);
  });

  it('only filters a single plain command', () => {
    assert.equal(filterableCategory('npm test'), 'test');
    assert.equal(filterableCategory('cd "/a b" && pnpm run test 2>&1'), 'test');
    for (const command of ['npm test; cat notes.txt', 'npm test | tee log', 'npm install && node x.js', 'echo $(npm test)', 'cat file.ts', 'git diff', 'node script.js']) {
      assert.equal(filterableCategory(command), null, command);
    }
  });

  it('detects common secret formats', () => {
    for (const secret of [`ghp_${'a'.repeat(36)}`, 'API_KEY=abcdefgh12345678', 'postgres://user:hunter2@db/x', 'Authorization: Bearer abcdefgh123', '-----BEGIN RSA PRIVATE KEY-----']) {
      assert.ok(holdsSecret(secret), secret);
    }
    assert.ok(!holdsSecret(testOutput));
  });
});

describe('storage', () => {
  it('scopes originals by project, expires and purges them', () => {
    const store = new Store(folder());
    const { handle } = store.save('one', 'Bash', 'original text', 3, 1000);
    assert.equal(store.read('one', handle, 2000), 'original text');
    assert.equal(store.read('two', handle, 2000), undefined);
    const later = 1000 + (RETENTION_DAYS + 1) * 86_400_000;
    assert.equal(store.read('one', handle, later), undefined);
    assert.equal(store.purge(false, later), 1);
    assert.equal(store.totals().outputs, 0);
    store.close();
  });

  it('gives different installations different handles', () => {
    const [a, b] = [new Store(folder()), new Store(folder())];
    assert.notEqual(a.save('p', 'Bash', 'same', 1).handle, b.save('p', 'Bash', 'same', 1).handle);
    a.close();
    b.close();
  });

  it('treats two spellings of a folder as one project where case is ignored', () => {
    assert.equal(projectId('/No/Such/Dir', 'win32'), projectId('/no/such/dir', 'win32'));
    assert.notEqual(projectId('/No/Such/Dir', 'linux'), projectId('/no/such/dir', 'linux'));
  });
});

const payload = (command: string, stdout: string, extra: object = {}) => ({
  hook_event_name: 'PostToolUse',
  tool_name: 'Bash',
  tool_input: { command },
  tool_response: { stdout, stderr: '', interrupted: false, isImage: false, noOutputExpected: false, ...extra },
});

describe('replacement', () => {
  it('keeps the output shape and stores the original first', () => {
    const store = new Store(folder());
    const updated = replacement(payload('npm test', testOutput), 'p', () => store)!;
    assert.deepEqual(Object.keys(updated), ['stdout', 'stderr', 'interrupted', 'isImage', 'noOutputExpected']);
    const handle = /handle=([0-9a-f]{32})/.exec(String(updated.stdout))![1]!;
    assert.equal(store.read('p', handle), testOutput);
    store.close();
  });

  it('changes nothing for secrets, large or interrupted results, or when storage fails', () => {
    const never = (): Store => assert.fail('nothing may be stored');
    assert.equal(replacement(payload('npm test', `${testOutput}\nAPI_KEY=abcdefgh12345678`), 'p', never), null);
    assert.equal(replacement(payload('npm test', testOutput, { persistedOutputPath: '/x' }), 'p', never), null);
    assert.equal(replacement(payload('npm test', testOutput, { interrupted: true }), 'p', never), null);
    assert.throws(() => replacement(payload('npm test', testOutput), 'p', () => { throw new Error('disk full'); }));
  });
});

const script = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));
const node = (file: string, input: string, env: Record<string, string>) =>
  spawnSync(process.execPath, ['--no-warnings', script(file)], { input, encoding: 'utf8', env: { ...process.env, ...env } });

describe('processes', () => {
  it('hook replaces, then the MCP server recalls within the same project only', () => {
    const env = { AION_DATA_DIR: folder(), CLAUDE_PROJECT_DIR: folder() };
    const hook = node('../src/plugin/hook.js', JSON.stringify(payload('npm test', testOutput)), env);
    const stdout: string = JSON.parse(hook.stdout).hookSpecificOutput.updatedToolOutput.stdout;
    const handle = /handle=([0-9a-f]{32})/.exec(stdout)![1]!;
    const requests = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'aion_recall', arguments: { handle, contains: 'expected' } } },
      { jsonrpc: '2.0', id: 3, method: 'nope' },
    ].map((r) => JSON.stringify(r)).join('\n');
    const ask = (project: string) => node('../src/plugin/mcp.js', `${requests}\n`, { ...env, AION_PROJECT_DIR: project }).stdout.trim().split('\n').map((l) => JSON.parse(l));
    const replies = ask(env.CLAUDE_PROJECT_DIR);
    assert.equal(replies.length, 3);
    assert.match(replies[1].result.content[0].text, /^103: {7}expected: 401/);
    assert.equal(replies[2].error.code, -32601);
    assert.equal(ask(folder())[1].result.isError, true);
  });

  it('hook fails open on bad input or an unusable store', () => {
    const blocked = path.join(folder(), 'file');
    spawnSync(process.execPath, ['-e', `require('fs').writeFileSync(${JSON.stringify(blocked)}, 'x')`]);
    for (const [input, env] of [['{not json', { AION_DATA_DIR: folder() }], [JSON.stringify(payload('npm test', testOutput)), { AION_DATA_DIR: blocked }]] as const) {
      const run = node('../src/plugin/hook.js', input, env);
      assert.equal(run.status, 0);
      assert.equal(run.stdout, '');
      assert.ok(!run.stderr.includes('handles case'));
    }
  });
});

describe('structure', () => {
  it('modules only import downwards', () => {
    const allowed: Record<string, string[]> = {
      policy: [],
      storage: [],
      filters: ['classify'],
      context: ['filters', 'policy', 'storage'],
      gateway: ['context', 'filters', 'policy', 'storage'],
      plugin: ['context', 'filters', 'policy', 'storage'],
    };
    // only the gateway may open a connection
    for (const file of readdirSync(script('../../src'), { recursive: true, encoding: 'utf8' })) {
      if (!file.endsWith('.js') || file.startsWith('gateway')) continue;
      assert.doesNotMatch(readFileSync(path.join(script('../../src'), file), 'utf8'), /node:(http|https|net|tls|dgram|dns)\b|\bfetch\(/, file);
    }
    const src = script('../../src');
    for (const [module, targets] of Object.entries(allowed)) {
      for (const file of readdirSync(path.join(src, module))) {
        for (const [, imported] of readFileSync(path.join(src, module, file), 'utf8').matchAll(/from '\.\.\/([a-z]+)/g)) {
          assert.ok(targets.includes(imported!), `${module} must not import ${imported}`);
        }
      }
    }
  });
});
