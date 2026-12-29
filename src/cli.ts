#!/usr/bin/env node
import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { analyze } from './analyze.ts';
import { render } from './render.ts';
import { findTranscripts, load } from './transcripts.ts';

const HELP = `aion-report: where Claude Code tokens go. Reads local transcripts only; no network.

  --dir <path>       transcript folder (default: $CLAUDE_CONFIG_DIR/projects or ~/.claude/projects)
  --since <days>     only the last N days
  --exclude <text>   skip project folders whose name contains this; may repeat
  --json             machine-readable output
  --help`;

async function main(): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        dir: { type: 'string' },
        since: { type: 'string' },
        exclude: { type: 'string', multiple: true },
        json: { type: 'boolean' },
        help: { type: 'boolean' },
      },
    }));
  } catch (error) {
    console.error(`${(error as Error).message}\n\n${HELP}`);
    return 2;
  }
  if (values.help) {
    console.log(HELP);
    return 0;
  }
  let since = 0;
  if (values.since !== undefined) {
    const days = Number(values.since);
    if (!Number.isFinite(days) || days <= 0) {
      console.error('--since needs a number of days above 0');
      return 2;
    }
    since = Date.now() - days * 86_400_000;
  }
  const root = path.resolve(values.dir ?? path.join(process.env.CLAUDE_CONFIG_DIR || path.join(homedir(), '.claude'), 'projects'));
  if (!(await stat(root).then((s) => s.isDirectory(), () => false))) {
    console.error(`No transcript folder at ${root}. Use --dir.`);
    return 1;
  }
  let unreadableFolders = 0;
  const files = await findTranscripts(root, values.exclude, () => unreadableFolders++);
  const report = analyze(await load(files), since);
  if (unreadableFolders) console.error(`${unreadableFolders} folder(s) could not be read and are missing from the report.`);
  console.log(values.json ? JSON.stringify(report, null, 2) : render(report));
  return 0;
}

process.exitCode = await main();
