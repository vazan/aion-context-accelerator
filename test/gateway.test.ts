import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { compress, filterableCategory } from '../src/filters/compress.js';
import { isProse, summarise } from '../src/gateway/backend.js';
import { addClearing } from '../src/gateway/clearing.js';
import { startGateway } from '../src/gateway/server.js';
import { HistoryMismatch, transform } from '../src/gateway/transform.js';
import { holdsSecret } from '../src/policy/secrets.js';
import { replay } from '../src/replay.js';
import { Store } from '../src/storage/store.js';

const temporary: string[] = [];
const folder = (): string => {
  const made = mkdtempSync(path.join(tmpdir(), 'aion-'));
  temporary.push(made);
  return made;
};
after(() => temporary.forEach((t) => rmSync(t, { recursive: true, force: true })));

const output = [...Array.from({ length: 200 }, (_, i) => `  ✓ handles case number ${i}`), 'Tests: 200 passed'].join('\n');
const call = (id: string) => ({ role: 'assistant', content: [{ type: 'thinking', thinking: 't', signature: 's' }, { type: 'tool_use', id, name: 'Bash', input: { command: 'npm test' } }] });
const result = (id: string) => ({ role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: output, is_error: true }] });
const first = { model: 'm', messages: [{ role: 'user', content: 'go' }, call('a'), result('a')] };

describe('transform', () => {
  it('rewrites only new results and sends the same bytes ever after', async () => {
    const store = new Store(folder());
    const one = await transform(JSON.stringify(first), 'p', store);
    assert.equal(one.changed, 1);
    const sent = JSON.parse(one.body);
    assert.deepEqual(sent.messages[1], first.messages[1]);
    assert.equal(sent.messages[2].content[0].is_error, true);
    assert.match(sent.messages[2].content[0].content, /^\[aion: /);

    const later = { model: 'm', messages: [...first.messages, call('b'), result('b')] };
    const two = JSON.parse((await transform(JSON.stringify(later), 'p', store)).body);
    assert.deepEqual(two.messages.slice(0, 3), sent.messages);
    store.close();
  });

  it('leaves older results it never decided on, and bodies it cannot re-encode exactly', async () => {
    const store = new Store(folder());
    const old = JSON.stringify({ messages: [...first.messages, { role: 'assistant', content: 'ok' }, { role: 'user', content: 'next' }] });
    assert.deepEqual(await transform(old, 'p', store), { body: old, changed: 0 });
    const spaced = JSON.stringify(first, null, 1);
    assert.deepEqual(await transform(spaced, 'p', store), { body: spaced, changed: 0 });
    await transform(JSON.stringify(first), 'p', store);
    await assert.rejects(transform(spaced, 'p', store), HistoryMismatch);
    store.close();
  });
});

describe('gateway', () => {
  it('forwards to its one upstream, streams the answer and refuses everything else', async () => {
    const seen: { url: string; key: unknown; body: string }[] = [];
    const upstream = http.createServer(async (req, res) => {
      let body = '';
      for await (const chunk of req) body += chunk;
      seen.push({ url: req.url!, key: req.headers['x-api-key'], body });
      res.writeHead(200, { 'content-type': 'text/event-stream', 'retry-after': '7' });
      res.write('event: ping\n\n');
      res.end('event: message_stop\n\n');
    });
    await new Promise<void>((done) => upstream.listen(0, '127.0.0.1', done));
    const store = new Store(folder());
    const logs: string[] = [];
    const gateway = await startGateway({
      project: 'p', store, compress: true, log: (l) => logs.push(l),
      upstream: `http://127.0.0.1:${(upstream.address() as { port: number }).port}`,
    });
    const post = (url: string, headers: Record<string, string>) => fetch(url, { method: 'POST', headers, body: JSON.stringify(first) });
    const ok = await post(`${gateway.url}/v1/messages?beta=true`, { 'x-api-key': 'test-key' });
    assert.equal(await ok.text(), 'event: ping\n\nevent: message_stop\n\n');
    assert.equal(ok.headers.get('retry-after'), '7');
    assert.equal(seen[0]!.url, '/v1/messages?beta=true');
    assert.equal(seen[0]!.key, 'test-key');
    assert.match(seen[0]!.body, /\[aion: /);
    assert.equal((await post(`${gateway.url}/v1/messages`, { authorization: 'Bearer x' })).status, 403);
    assert.equal((await post(`${gateway.url}/v1/files`, { 'x-api-key': 'k' })).status, 404);
    assert.equal((await post(`${new URL(gateway.url).origin}/v1/messages`, { 'x-api-key': 'k' })).status, 404);
    const rebound = await new Promise<number>((done) => {
      http.get(`${gateway.url}/api/hello`, { headers: { host: 'evil.example' } }, (r) => done(r.statusCode!));
    });
    assert.equal(rebound, 403);
    assert.equal(seen.length, 1);
    assert.ok(!logs.join().includes('test-key'));
    await gateway.close();
    upstream.close();
    store.close();
  });
});

describe('additions', () => {
  it('minifies JSON without touching values', () => {
    const value = JSON.stringify(Array.from({ length: 80 }, (_, i) => ({ id: i, name: 'two  spaces "quoted"' })), null, 4).replace('"id": 0', '"id": 12345678901234567890');
    const out = compress('json', value)!;
    assert.ok(out.text.includes('12345678901234567890'));
    assert.ok(out.text.includes('two  spaces \\"quoted\\"'));
    assert.deepEqual(JSON.parse(out.text), JSON.parse(value));
    assert.equal(filterableCategory('gh api repos/a/b'), 'json');
    assert.equal(filterableCategory('cat package.json'), null);
    assert.equal(filterableCategory('npm run report'), null);
  });

  it('no longer treats dated file names as matches, and knows more secrets', () => {
    const listing = Array.from({ length: 200 }, (_, i) => `logs/app-2026-01-${i}-x.log`).join('\n');
    assert.equal(compress('search', listing), null);
    for (const secret of ['DB_PASS=abcdefgh1', 'aws_secret_access_key = abcdefgh123', `glpat-${'a'.repeat(20)}`, `sk_live_${'a'.repeat(24)}`]) {
      assert.ok(holdsSecret(secret), secret);
    }
  });

  it('caps the store and audits without content', () => {
    process.env.AION_MAX_STORE_MB = '1';
    const store = new Store(folder());
    let last = '';
    for (let i = 0; i < 80; i++) last = store.save('p', 'Bash', `${i} secret-content ${'x'.repeat(50_000)}`, 10, 1000 + i).handle;
    delete process.env.AION_MAX_STORE_MB;
    assert.ok(store.totals().outputs < 40);
    assert.ok(store.read('p', last, 2000));
    assert.ok(!JSON.stringify(store.auditLog()).includes('secret-content'));
    store.close();
  });

  it('wraps a failing command and keeps its exit code', () => {
    const work = folder();
    writeFileSync(path.join(work, 'x.test.js'), `for (let i = 0; i < 150; i++) require('node:test')('case ' + i, () => {});\nrequire('node:test')('bad', () => { throw new Error('boom') });`);
    const env: NodeJS.ProcessEnv = { ...process.env, AION_DATA_DIR: folder() };
    delete env.NODE_TEST_CONTEXT; // otherwise the inner test run reports to this one and exits 0
    const done = spawnSync(process.execPath, ['--no-warnings', fileURLToPath(new URL('../src/aion.js', import.meta.url)), 'run', 'node --test --test-reporter=spec x.test.js'], {
      cwd: work, encoding: 'utf8', env,
    });
    assert.equal(done.status, 1);
    assert.match(done.stdout, /^\[aion: /);
    assert.match(done.stdout, /boom/);
  });

  it('replays transcripts into numbers only', async () => {
    const root = folder();
    mkdirSync(path.join(root, 'project'));
    const lines = [{ message: { content: call('a').content } }, { message: { content: [{ type: 'tool_result', tool_use_id: 'a', content: output }] } }];
    writeFileSync(path.join(root, 'project', 's.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n'));
    const out = await replay(root);
    assert.equal(out.total.shortened, 1);
    assert.ok(out.total.after < out.total.characters);
    assert.ok(!JSON.stringify(out).includes('handles case'));
  });
});

describe('optional gateway features', () => {
  it('adds server-side clearing without overriding the client', () => {
    const body = JSON.stringify({ tools: [], context_management: { edits: [{ type: 'clear_thinking_20251015', keep: 'all' }] } });
    const edits = JSON.parse(addClearing(body)!).context_management.edits;
    assert.deepEqual(edits.map((e: { type: string }) => e.type), ['clear_thinking_20251015', 'clear_tool_uses_20250919']);
    assert.equal(addClearing(addClearing(body)!), null);
    assert.equal(addClearing(JSON.stringify({ messages: [] })), null);
  });

  it('summarises only listed prose, keeps the original, and falls back when the server fails', async () => {
    const prose = Array.from({ length: 200 }, (_, i) => `The release notes mention item ${i} and describe how it behaves in daily use.`).join('\n');
    assert.ok(isProse('WebFetch', prose));
    for (const [tool, text] of [['Read', prose], ['WebFetch', `{${prose}`], ['WebFetch', `${prose}\nAPI_KEY=abcdefgh12345678`], ['WebFetch', `${prose}\nerror: boom`]] as const) {
      assert.ok(!isProse(tool, text), tool);
    }
    let status = 200;
    const seen: { url?: string; authorization?: string } = {};
    const server = http.createServer((req, res) => {
      seen.url = req.url;
      seen.authorization = req.headers.authorization;
      req.resume();
      req.on('end', () => {
        res.writeHead(status);
        res.end(JSON.stringify({ choices: [{ message: { content: 'short summary' } }] }));
      });
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const backend = { url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, model: 'm', tools: ['WebFetch'] };
    const body = (id: string) => JSON.stringify({ messages: [{ role: 'assistant', content: [{ type: 'tool_use', id, name: 'WebFetch', input: {} }] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: prose }] }] });
    const store = new Store(folder());
    const out = await transform(body('x'), 'p', store, backend);
    assert.match(out.body, /lossy summary/);
    assert.equal(store.read('p', /handle=([0-9a-f]{32})/.exec(out.body)![1]!), prose);
    const keyed = { ...backend, url: `${backend.url}/v1/`, apiKey: 'test-only-key' };
    assert.equal(await summarise(keyed, prose), 'short summary');
    assert.deepEqual(seen, { url: '/v1/chat/completions', authorization: 'Bearer test-only-key' });
    status = 401;
    let reason = '';
    assert.equal(await summarise(keyed, prose, (why) => (reason = why)), null);
    assert.equal(reason, 'HTTP 401');
    status = 500;
    assert.equal((await transform(body('y'), 'p', store, backend)).changed, 0);
    server.close();
    store.close();
  });

  it('keeps pinned originals and reports states', () => {
    const store = new Store(folder());
    const { handle } = store.save('p', 'Bash', 'kept', 1, 1000);
    store.save('p', 'Bash', 'old', 1, 1000);
    assert.ok(store.pin('p', handle, true, 2000));
    const later = 1000 + 30 * 86_400_000;
    assert.deepEqual(store.states(later), { compressed: 0, recalled: 0, pinned: 1, expired: 1 });
    store.purge(false, later);
    assert.equal(store.read('p', handle, later), 'kept');
    store.close();
  });
});
