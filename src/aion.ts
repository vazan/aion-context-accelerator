#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { dataDirectory, projectId, Store } from './storage/store.ts';

const HELP = `aion: manage the originals kept by the aion-context plugin

  aion stats             what has been shortened, all projects
  aion recall <handle>   print an original from the project in the current folder
  aion purge             delete expired originals
  aion purge --all       delete every original (cannot be undone)`;

function main(): number {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: { all: { type: 'boolean' }, help: { type: 'boolean' } } });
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
  if (!['stats', 'recall', 'purge'].includes(command) || (command === 'recall' && !argument)) {
    console.error(HELP);
    return 2;
  }
  const store = new Store();
  try {
    if (command === 'stats') console.log(JSON.stringify({ directory: dataDirectory(), ...store.totals() }, null, 2));
    else if (command === 'purge') console.log(`${store.purge(values.all ?? false)} original(s) deleted`);
    else {
      const original = store.read(projectId(process.cwd()), argument!);
      if (original === undefined) {
        console.error('No such output for this project, or it has expired.');
        return 1;
      }
      process.stdout.write(original);
    }
    return 0;
  } finally {
    store.close();
  }
}

process.exitCode = main();
