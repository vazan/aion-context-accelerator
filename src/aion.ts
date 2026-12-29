#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { askSecret } from './ask.ts';
import { shrink } from './context/shrink.ts';
import { filterableCategory } from './filters/compress.ts';
import { summarise, type Backend } from './gateway/backend.ts';
import { startGateway } from './gateway/server.ts';
import { loadConfig, skipped, type Config } from './policy/config.ts';
import { replay } from './replay.ts';
import { estimate } from './routing.ts';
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
      --backend-key               ask for the server's API key (hidden; or set AION_BACKEND_API_KEY)
  aion backend-test --backend URL --backend-model M [--backend-key]
                                  send a made-up text to your server and say what came back
  aion replay [--since days] [--exclude name] [--dir path]
                                  what the filters would have saved on your own transcripts
  aion route [--since days] [--exclude name] [--dir path]
                                  what your subagentModels rules would have cost on your own transcripts
  aion doctor                     check this installation
  aion config                     the settings in force in this folder`;

const config = (): Config & { problems: string[] } => loadConfig(dataDirectory(), process.cwd());
const openStore = (): Store => new Store(dataDirectory(), config());

/** The shortened text, or null to print the original. Never throws. */
function shortened(command: string, text: string, store: () => Store): string | null {
  try {
    const settings = config();
    const kind = settings.enabled && !skipped(command, settings) ? filterableCategory(command) : null;
    return kind ? shrink(kind, text, projectId(process.cwd()), 'run', store) : null;
  } catch {
    return null;
  }
}

/** Used by the wrapper hook at the end of a pipe. */
async function filter(command: string): Promise<number> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  const raw = Buffer.concat(chunks);
  let store: Store | undefined;
  process.stdout.write(shortened(command, raw.toString('utf8'), () => (store ??= openStore())) ?? raw);
  store?.close();
  return 0;
}

function run(command: string): number {
  const done = spawnSync(command, { shell: true, encoding: 'utf8', maxBuffer: 20_000_000, stdio: ['inherit', 'pipe', 'pipe'] });
  if (done.error) {
    console.error(`aion: ${done.error.message}`);
    return 1;
  }
  let store: Store | undefined;
  for (const [text, stream] of [[done.stdout, process.stdout], [done.stderr, process.stderr]] as const) {
    stream.write(shortened(command, text, () => (store ??= openStore())) ?? text);
  }
  store?.close();
  return done.status ?? 1;
}

async function testBackend(backend: Backend): Promise<number> {
  const sample = Array.from({ length: 80 }, (_, i) => `Section ${i + 1} of this made-up handbook repeats that the office opens at nine and that visitors sign the register.`).join('\n');
  let reason = 'no usable answer';
  const started = Date.now();
  const summary = await summarise(backend, sample, (why) => (reason = why));
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  console.log(summary ? `ok: ${sample.length} characters summarised to ${summary.length} in ${seconds} s` : `FAIL after ${seconds} s: ${reason}`);
  return summary ? 0 : 1;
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
  const broken = config().problems;
  checks.push([broken.length ? `configuration (not understood: ${broken.join(', ')})` : 'configuration', !broken.length]);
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
        'backend-key': { type: 'boolean' },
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
  const known = ['stats', 'recall', 'pin', 'unpin', 'audit', 'purge', 'run', 'gateway', 'replay', 'doctor', 'filter', 'config', 'route', 'backend-test'];
  if (!known.includes(command) || (['recall', 'run', 'pin', 'unpin', 'filter'].includes(command) && !argument) || !Number.isInteger(port) || port < 0 || port > 65535 || !(days >= 0)) {
    console.error(HELP);
    return 2;
  }
  const backendKey = async (): Promise<string | undefined> =>
    values['backend-key'] ? await askSecret('API key of your model server (hidden): ') : process.env.AION_BACKEND_API_KEY;
  if (command === 'backend-test') {
    if (!/^https?:\/\//.test(values.backend ?? '') || !values['backend-model']) {
      console.error('Give --backend http(s)://... and --backend-model.');
      return 2;
    }
    return testBackend({ url: values.backend!, model: values['backend-model'], tools: [], apiKey: await backendKey() });
  }
  const backendParts = [values.backend, values['backend-model'], values['backend-tools']];
  if (backendParts.some(Boolean) && (!backendParts.every(Boolean) || !/^https?:\/\//.test(values.backend!) || values['pass-through'])) {
    console.error('A backend needs --backend http(s)://..., --backend-model and --backend-tools, and no --pass-through.');
    return 2;
  }
  if (command === 'run') return run(argument!);
  if (command === 'filter') return filter(argument!);
  if (command === 'config') {
    console.log(JSON.stringify(config(), null, 2));
    return 0;
  }
  if (command === 'doctor') return doctor();
  if (command === 'replay' || command === 'route') {
    const claudeHome = process.env.CLAUDE_CONFIG_DIR || path.join(homedir(), '.claude');
    const directory = values.dir ?? path.join(claudeHome, 'projects');
    if (!existsSync(directory)) {
      console.error('Transcript folder not found.');
      return 1;
    }
    const since = days ? Date.now() - days * 86_400_000 : 0;
    const rules = config().subagentModels;
    if (command === 'route' && !Object.keys(rules).length) console.error('No subagentModels rules are set; this shows current cost by agent type.');
    const result = command === 'replay' ? await replay(directory, values.exclude, since) : await estimate(directory, rules, values.exclude, since);
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }
  const settings = config();
  const store = openStore();
  if (command === 'gateway') {
    const gateway = await startGateway({
      project: projectId(process.cwd()),
      store,
      port,
      compress: !values['pass-through'] && settings.enabled,
      clearOld: values['clear-old-tool-results'] ?? false,
      backend: values.backend
        ? { url: values.backend, model: values['backend-model']!, tools: values['backend-tools']!.split(','), apiKey: await backendKey() }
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
