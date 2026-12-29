#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { shrink } from './context/shrink.ts';
import { filterableCategory } from './filters/compress.ts';
import { startGateway } from './gateway/server.ts';
import { replay } from './replay.ts';
import { dataDirectory, projectId, Store } from './storage/store.ts';

const HELP = `aion: local context tools for Claude Code

  aion stats                      what has been shortened, all projects
  aion recall <handle>            print an original from the project in the current folder
  aion pin|unpin <handle>         keep an original past 7 days, or stop keeping it
  aion audit                      recent actions (no content)
  aion purge                      delete expired originals
  aion purge --all                delete every original (cannot be undone)
  aion run "<command>"            run a command and shorten its output, also when it fails
  aion gateway [--port N]         local API proxy (API keys only); --pass-through changes nothing
      --clear-old-tool-results    ask the API to clear old tool results (beta; rewrites the prompt cache)
      --backend URL --backend-model M --backend-tools a,b
                                  summarise long prose from these tools on your own server (lossy)
  aion replay [--since days] [--exclude name] [--dir path]
                                  what the filters would have saved on your own transcripts
  aion doctor                     check this installation`;

function run(command: string): number {
  const done = spawnSync(command, { shell: true, encoding: 'utf8', maxBuffer: 20_000_000, stdio: ['inherit', 'pipe', 'pipe'] });
  if (done.error) {
    console.error(`aion: ${done.error.message}`);
    return 1;
  }
  const kind = filterableCategory(command);
  let store: Store | undefined;
  for (const [text, stream] of [[done.stdout, process.stdout], [done.stderr, process.stderr]] as const) {
    let shown: string | null = null;
    try {
      if (kind) shown = shrink(kind, text, projectId(process.cwd()), 'run', () => (store ??= new Store()));
    } catch {
      // the original is printed instead
    }
    stream.write(shown ?? text);
  }
  store?.close();
  return done.status ?? 1;
}

function doctor(): number {
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const [major, minor] = process.versions.node.split('.').map(Number) as [number, number];
  const checks: [string, boolean][] = [
    [`Node ${process.versions.node} (22.17 or later)`, major > 22 || (major === 22 && minor >= 17)],
    ['plugin files built', ['dist/plugin/hook.js', 'dist/plugin/mcp.js', 'hooks/hooks.json', '.claude-plugin/plugin.json'].every((f) => existsSync(path.join(root, f)))],
  ];
  try {
    new Store().close();
    checks.push([`store usable in ${dataDirectory()}`, true]);
  } catch {
    checks.push([`store usable in ${dataDirectory()}`, false]);
  }
  for (const [name, ok] of checks) console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
  return checks.every(([, ok]) => ok) ? 0 : 1;
}

async function main(): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        all: { type: 'boolean' },
        help: { type: 'boolean' },
        port: { type: 'string' },
        'pass-through': { type: 'boolean' },
        'clear-old-tool-results': { type: 'boolean' },
        backend: { type: 'string' },
        'backend-model': { type: 'string' },
        'backend-tools': { type: 'string' },
        since: { type: 'string' },
        exclude: { type: 'string', multiple: true },
        dir: { type: 'string' },
      },
    });
  } catch (error) {
    console.error(`${(error as Error).message}\n\n${HELP}`);
    return 2;
  }
  const { values, positionals } = parsed;
  const [command, argument] = positionals;
  if (values.help || !command) {
    console.log(HELP);
    return 0;
  }
  const port = Number(values.port ?? 0);
  const days = values.since === undefined ? 0 : Number(values.since);
  const known = ['stats', 'recall', 'pin', 'unpin', 'audit', 'purge', 'run', 'gateway', 'replay', 'doctor'];
  if (!known.includes(command) || (['recall', 'run', 'pin', 'unpin'].includes(command) && !argument) || !Number.isInteger(port) || port < 0 || port > 65535 || !(days >= 0)) {
    console.error(HELP);
    return 2;
  }
  const backendParts = [values.backend, values['backend-model'], values['backend-tools']];
  if (backendParts.some(Boolean) && (!backendParts.every(Boolean) || !/^https?:\/\//.test(values.backend!) || values['pass-through'])) {
    console.error('A backend needs --backend http(s)://..., --backend-model and --backend-tools, and no --pass-through.');
    return 2;
  }
  if (command === 'run') return run(argument!);
  if (command === 'doctor') return doctor();
  if (command === 'replay') {
    const config = process.env.CLAUDE_CONFIG_DIR || path.join(homedir(), '.claude');
    const directory = values.dir ?? path.join(config, 'projects');
    if (!existsSync(directory)) {
      console.error('Transcript folder not found.');
      return 1;
    }
    console.log(JSON.stringify(await replay(directory, values.exclude, days ? Date.now() - days * 86_400_000 : 0), null, 2));
    return 0;
  }
  const store = new Store();
  if (command === 'gateway') {
    const gateway = await startGateway({
      project: projectId(process.cwd()),
      store,
      port,
      compress: !values['pass-through'],
      clearOld: values['clear-old-tool-results'] ?? false,
      backend: values.backend
        ? { url: values.backend, model: values['backend-model']!, tools: values['backend-tools']!.split(',') }
        : undefined,
      log: (line) => console.error(line),
    });
    console.log(`Gateway listening. For a Claude Code session using an API key, set:\n  ANTHROPIC_BASE_URL=${gateway.url}\nStop with Ctrl+C.`);
    await new Promise<void>((resolve) => process.once('SIGINT', () => resolve()));
    await gateway.close();
    store.close();
    return 0;
  }
  try {
    if (command === 'stats') console.log(JSON.stringify({ directory: dataDirectory(), ...store.totals(), states: store.states() }, null, 2));
    else if (command === 'audit') for (const e of store.auditLog()) console.log(`${e.at} ${e.action} ${e.detail}`);
    else if (command === 'purge') console.log(`${store.purge(values.all ?? false)} original(s) deleted`);
    else if (command === 'pin' || command === 'unpin') {
      if (!store.pin(projectId(process.cwd()), argument!, command === 'pin')) {
        console.error('No such output for this project, or it has expired.');
        return 1;
      }
      store.audit(command, argument!);
    } else {
      const original = store.read(projectId(process.cwd()), argument!);
      if (original === undefined) {
        console.error('No such output for this project, or it has expired.');
        return 1;
      }
      store.audit('recall', argument!);
      process.stdout.write(original);
    }
    return 0;
  } finally {
    store.close();
  }
}

process.exitCode = await main();
