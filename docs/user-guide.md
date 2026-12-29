# User guide

## Requirements

- Node 22.17 or later (the store uses the built-in `node:sqlite`)
- pnpm, to build
- Claude Code, for the plugin. Hook behavior was observed with 2.1.358 on Windows.

## Build

```sh
pnpm install --frozen-lockfile
pnpm run build
```

The build writes `dist/`. The plugin and both commands run from there, so **rebuild after every update of the source**.

`pnpm run build` does not put `aion` or `aion-report` on your `PATH`. In the examples below, run `node dist/aion.js` for `aion` and `node dist/cli.js` for `aion-report`, from this folder or with a full path.

## The plugin

### Load it

Go to the project you want to work in, then:

```sh
claude --plugin-dir "/path/to/this/folder"
```

This loads it for that session only.

### Or install it

```sh
pnpm run bundle
claude plugin marketplace add "/path/to/this/folder/release"
claude plugin install aion-context@aion
```

`bundle` writes `release/`, a plugin with no dependencies to install. Claude Code reads it from that folder, so keep it and bundle again after an update. Installing the source folder itself fails on Windows.

### What you will see

When a supported command prints a lot of repetitive output, the model receives a shorter version that starts with a line like this:

```
[aion: 12 of 215 lines shown; full output: aion_recall handle=3f9c…]
```

and contains `[aion: N line(s) omitted]` where lines were removed. The model can get the original back with the `aion_recall` tool. You do not need to do anything.

### What is shortened

| Output of | What is removed |
|---|---|
| test runners | passing test lines, repetitive runs |
| package managers (`npm`, `pnpm`, `yarn`, `pip`), except `… run <script>` | download and progress lines, repetitive runs |
| commands that print JSON (`gh`, `curl`, `kubectl`, `aws`, `--json`, …) | layout whitespace only; values unchanged |
| builds and linters | progress lines, repetitive runs |
| `git` (not `diff` or `show`) | usage hints and transfer progress |
| searches, including `Grep` in content mode | matches after the fifth in each file |

Output is left exactly as it was when **any** of these is true:

- it is under 2,000 characters, or shortening would save less than 20%
- the command **failed** (non-zero exit): the hook is not called for failures
- the command is a chain or a pipe (`&&`, `;`, `|`, redirects), except a leading `cd … &&` and a trailing `2>&1`
- the command is not recognised
- it looks like it contains a secret
- it is large enough (about 30,000 characters) that Claude Code already shows only a preview
- it was interrupted or is an image
- anything goes wrong (the hook fails open)

File reads (`Read`, `cat`, `head`, …) and `git diff` are never shortened.

### Check what it did

```sh
node dist/aion.js stats
```

```json
{
  "directory": "…/aion",
  "outputs": 3,
  "originalCharacters": 41200,
  "shownCharacters": 9800
}
```

These are characters, not tokens, and cover outputs still in the store, not all time.

To print an original yourself, run from the project's root folder:

```sh
node /path/to/this/folder/dist/aion.js recall <handle>
```

### Delete stored originals

```sh
node dist/aion.js purge
```

deletes expired ones (this also happens at each session start).

```sh
node dist/aion.js purge --all
```

deletes every original in all projects. **This cannot be undone**: earlier handles stop working.

### Remove the plugin

1. If installed: `claude plugin uninstall aion-context@aion`, then `claude plugin marketplace remove aion`. Otherwise start Claude Code without `--plugin-dir`.
2. To remove stored data as well, delete the data directory (see [reference](reference.md#data-directory)). This also removes the key.

Loading with `--plugin-dir` edits no settings; installing records the plugin in your Claude Code user settings.

## Failed commands: `aion run`

Claude Code does not let a hook replace the output of a failed command. Run it through the wrapper instead; the exit code is kept:

```sh
node /path/to/this/folder/dist/aion.js run "npm test"
```

To keep an original past 7 days: `node dist/aion.js pin <handle>` (undo with `unpin`), from the project folder.

### Or wrap commands automatically

With `"wrapFailedCommands": true` in **your** settings file (below), single test, build and package commands run by the `Bash` tool are rewritten to pipe their output through `aion filter`, so failing output is shortened too. The exit status is kept; stderr is merged into stdout. It is off by default because it changes what your permission rules see: a rule such as `Bash(npm test:*)` no longer covers the whole command, so you are asked, and a non-interactive run denies it. `PowerShell` and commands starting with `cd` are not wrapped.

## Settings

`aion.config.json` in the data directory (yours), then in the project root. `node dist/aion.js config`, run from the project, shows what is in force.

| Key | Default | A project file may |
|---|---|---|
| `enabled` | true | only turn off |
| `retentionDays` | 7 | only shorten |
| `maxStoreMb` | 200 | only lower |
| `skipCommands` (list of command beginnings) | [] | only add |
| `wrapFailedCommands` | false | only turn off |

A file with invalid JSON, an unknown key or a wrong value turns shortening off until it is fixed; `node dist/aion.js doctor` names it.

Claude can also search the stored originals with the `aion_search` tool, and shortened searches list the line numbers of the matches left out.

## Choose the model of subagents

Off by default. In **your** settings file:

```json
{ "subagentModels": { "*": "sonnet", "Explore": "haiku" } }
```

Keys are subagent type names, `*` allowed; the most specific wins. A model asked for in the call is kept. A rule **overrides the model set in an agent's own definition**, so name only the agents you want to change. A project file cannot set models; `"subagentModels": {}` there turns routing off.

```sh
node dist/aion.js route --since 14
```

shows what your rules would have cost on your transcripts. It reprices the same tokens and says nothing about quality: see [the measurement](09-routing.md).

## The gateway

For sessions that use an **API key** only; subscription sign-ins are refused.

```sh
node dist/aion.js gateway
```

It prints an `ANTHROPIC_BASE_URL` to set for that Claude Code session. Start it from the project folder, keep it running for the whole session, and load the plugin too so that `aion_recall` works. `--pass-through` forwards everything unchanged.

It binds to 127.0.0.1, sends only to api.anthropic.com, and shortens only tool results that are new in a request. Its choice is remembered for 30 days so later requests are identical. Do not run `purge --all` or add the gateway in the middle of a session.

### Optional gateway features (both off by default)

`--clear-old-tool-results` asks the API to clear old tool results (server-side context editing, beta). Claude Code keeps its full history and thinking stays valid, but each clearing writes the prompt cache again, and Claude may need to read something a second time. Not yet tried against the real API.

`--backend http://host:8000 --backend-model <model> --backend-tools WebFetch` summarises long prose from the listed tools on a server you run (OpenAI-compatible, for example vLLM). **It is lossy.** Code, diffs, JSON, errors, secrets, file reads and shell output are never sent; the original is stored and can be recalled; on error or timeout the text is left as it was. If the server needs a key, add `--backend-key` to type it hidden, or set `AION_BACKEND_API_KEY`; it is held in memory only. Check the server first with `node dist/aion.js backend-test --backend <url> --backend-model <model> --backend-key`, which sends a made-up text. Over plain `http`, the key and the text cross your network unencrypted.

## What would it save?

```sh
node dist/aion.js replay
```

Runs the filters over your recorded transcripts. It stores and sends nothing and prints numbers only. `node dist/aion.js doctor` checks the installation, `node dist/aion.js audit` lists recent actions.

## The usage report

```sh
node dist/cli.js
```

| Option | Effect |
|---|---|
| `--since 14` | only the last 14 days |
| `--exclude name` | skip project folders whose name contains `name`; may repeat |
| `--dir path` | another transcript folder (default `$CLAUDE_CONFIG_DIR/projects`, else `~/.claude/projects`) |
| `--json` | machine-readable output |
| `--help` | list the options |

It only reads. It prints numbers and fixed category names: no prompts, code, commands, paths or project names.

### Reading it

- **Cost** is an estimate at API list prices held in [src/pricing.ts](../src/pricing.ts). A subscription does not charge or count this way.
- **Context per request** is all input tokens sent in one request, cached or not.
- **Long context written to cache again** means a cached copy expired or was lost, for example after an idle period.
- **Tool results** are measured in characters, not tokens.
- The transcript format is undocumented and can change with any Claude Code release.

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| Nothing is ever shortened | Check the list above. Also check `dist/` exists and the session was started with `--plugin-dir` |
| `aion: <ErrorName>; output left unchanged` in hook messages | The hook failed and the original output was kept. Check that the data directory is writable and `key` is 32 bytes |
| `No such output for this project, or it has expired.` | Older than 7 days, purged, or a different project folder. `recall` on the command line must run from the same folder the session used as project root |
| `No transcript folder at …` | Pass `--dir` |
| `ExperimentalWarning: SQLite …` from `aion` | Harmless on Node 22 |
| Report says some requests have no price | A model missing from `src/pricing.ts`; its requests are left out of cost |
