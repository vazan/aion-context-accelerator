import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { compress } from '../src/filters/compress.js';
import { DEFAULTS, loadConfig } from '../src/policy/config.js';
import { wrapped } from '../src/plugin/wrap.js';
import { Store } from '../src/storage/store.js';

const temporary: string[] = [];
const folder = (config?: unknown): string => {
  const made = mkdtempSync(path.join(tmpdir(), "aion o'x "));
  temporary.push(made);
  if (config !== undefined) writeFileSync(path.join(made, 'aion.config.json'), typeof config === 'string' ? config : JSON.stringify(config));
  return made;
};
after(() => temporary.forEach((t) => rmSync(t, { recursive: true, force: true })));

describe('configuration', () => {
  it('lets a project tighten and never loosen', () => {
    const user = folder({ enabled: false, retentionDays: 3, skipCommands: ['npm'] });
    const project = folder({ enabled: true, retentionDays: 90, wrapFailedCommands: true, skipCommands: ['go'] });
    const config = loadConfig(user, project);
    assert.equal(config.enabled, false);
    assert.equal(config.retentionDays, 3);
    assert.equal(config.wrapFailedCommands, false);
    assert.deepEqual(config.skipCommands, ['npm', 'go']);
  });

  it('turns shortening off for a file it cannot understand', () => {
    assert.equal(loadConfig(folder(), folder()).enabled, true);
    for (const bad of ['{nope', { upstream: 'http://x' }, { retentionDays: -1 }, '[]']) {
      const config = loadConfig(folder(), folder(bad));
      assert.equal(config.enabled, false, JSON.stringify(bad));
      assert.equal(config.problems.length, 1);
    }
  });
});

describe('wrapper', () => {
  const on = { ...DEFAULTS, wrapFailedCommands: true };
  const bash = (command: string, extra: object = {}) => ({ tool_name: 'Bash', tool_input: { command, ...extra } });

  it('is off by default and leaves anything unsure alone', () => {
    assert.equal(wrapped(bash('npm test'), 'a.js', DEFAULTS), null);
    for (const command of ['npm test; ls', 'cd x && npm test', 'git status', 'cat a', 'npm test | tail']) {
      assert.equal(wrapped(bash(command), 'a.js', on), null, command);
    }
    assert.equal(wrapped(bash('npm test', { run_in_background: true }), 'a.js', on), null);
    assert.equal(wrapped(bash('npm test'), 'a.js', { ...on, skipCommands: ['npm'] }), null);
  });

  it('shortens a failing command in the same shell and keeps its exit status', () => {
    const shell = process.platform === 'win32' ? path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Git', 'bin', 'bash.exe') : 'bash';
    const work = folder();
    writeFileSync(path.join(work, 'x.test.js'), "for (let i = 0; i < 150; i++) require('node:test')('case ' + i, () => {});\nrequire('node:test')('bad', () => { throw new Error('boom') });");
    const cli = fileURLToPath(new URL('../src/aion.js', import.meta.url));
    const input = wrapped(bash('node --test --test-reporter=spec x.test.js 2>&1'), cli, on)!;
    const env: NodeJS.ProcessEnv = { ...process.env, AION_DATA_DIR: folder() };
    delete env.NODE_TEST_CONTEXT;
    const done = spawnSync(shell, ['-c', String(input.command)], { cwd: work, encoding: 'utf8', env });
    assert.equal(done.status, 1, done.stderr);
    assert.match(done.stdout, /^\[aion: /);
    assert.match(done.stdout, /boom/);
  });
});

describe('search', () => {
  it('lists where omitted matches are', () => {
    const input = Array.from({ length: 80 }, (_, i) => `src/a.ts:${i + 1}:const value = lookup(table, ${i});`).join('\n');
    assert.match(compress('search', input)!.text, /\[aion: more matches in src\/a\.ts at lines 6-80\]/);
  });

  it('finds stored originals within the project only', () => {
    const store = new Store(folder());
    store.save('p', 'Bash', 'one\nneedle here\nthree', 1);
    assert.equal(store.search('p', 'needle').length, 1);
    assert.equal(store.search('q', 'needle').length, 0);
    store.close();
  });
});
