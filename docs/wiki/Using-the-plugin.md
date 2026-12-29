[Version française](Utiliser-le-plugin)

# Using the plugin

There is nothing to do: work with Claude Code as usual. When a supported command prints a lot of repetitive lines, Claude receives a shorter version. This one comes from a real run (through `aion run`) of 200 passing tests and 1 failure:

```
[aion: 7 of 207 lines shown; full output: aion_recall handle=0c79cc6803f61ea442430cc6eff4f0e3]

> test
> node t.js

[aion: 200 line(s) omitted]
  ✗ rejects a bad token
Tests: 1 failed, 200 passed
```

Claude can fetch the full text with the `aion_recall` tool.

## What gets shortened

Test runners, package installs, builds and linters, `git` (not `diff`/`show`), searches including `Grep` content results (5 matches per file), and JSON output (whitespace only).

## What is left alone

Outputs under 2,000 characters or saving under 20%, failed commands, chained or piped commands, `npm run <script>`, file reads, diffs, anything that looks like a secret, and very large outputs that Claude Code already previews.

Tip: a single plain command (`npm test`) can be shortened; `npm install && npm test` cannot.

Settings go in `aion.config.json` (your data folder, or the project root, which can only make things stricter): `enabled`, `retentionDays`, `maxStoreMb`, `skipCommands`, `wrapFailedCommands`. Claude can also search stored originals with `aion_search`.

## Commands

Run from the repository folder, or use the full path to `dist/aion.js`.

| Command | Effect |
|---|---|
| `node dist/aion.js stats` | how much was shortened (characters) |
| `node dist/aion.js recall <handle>` | print an original; run from your project's root |
| `node dist/aion.js pin <handle>` / `unpin` | keep an original past 7 days, or stop |
| `node dist/aion.js audit` | recent actions, no content |
| `node dist/aion.js replay` | what the filters would save on your transcripts |
| `node dist/aion.js purge` | delete expired originals |
| `node dist/aion.js purge --all` | delete everything. **Cannot be undone** |
