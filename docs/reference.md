# Reference

## `aion`

| Command | Effect | Exit |
|---|---|---|
| `aion stats` | JSON totals for all projects, the data directory, and states: compressed, recalled, pinned, expired | 0 |
| `aion recall <handle>` | writes the original to stdout; project = current folder | 0, or 1 if not found or expired |
| `aion purge` | deletes expired originals | 0 |
| `aion purge --all` | deletes every original and the gateway ledger | 0 |
| `aion pin\|unpin <handle>` | keep an original from expiry and the size limit, or stop | 0 or 1 |
| `aion audit` | last 50 actions: time, action, handle, sizes | 0 |
| `aion run "<command>"` | runs it in the shell, shortens output of a supported command | the command's own |
| `aion gateway [--port N] [--pass-through]` | proxy until Ctrl+C | 0 |
| `aion replay [--since days] [--exclude name] [--dir path]` | JSON: results, shortened, characters, after | 0, 1 if no folder |
| `aion doctor` | checks Node, built files, store, settings files | 0 or 1 |
| `aion route [--since days] [--exclude name] [--dir path]` | JSON: recorded and repriced cost by agent type under `subagentModels` | 0, 1 if no folder |
| `aion config` | JSON: settings in force in this folder, and files not understood | 0 |
| `aion filter -- "<command>"` | reads output on stdin and writes it, shortened if supported; used by the wrapping hook | 0 |
| `aion`, `aion --help` | help | 0 |
| unknown command or option, `recall` without handle | help on stderr | 2 |

## `aion-report`

Options are in the [user guide](user-guide.md#the-usage-report). Exit 0 on success, 1 if the transcript folder does not exist, 2 on a bad option or `--since` value.

### `--json` fields

| Field | Content |
|---|---|
| `pricesAsOf` | date of the price table |
| `files`, `unreadableFiles`, `badLines` | input health |
| `firstRequest`, `lastRequest`, `claudeCodeVersions` | period and versions covered |
| `sessions`, `subagentRuns`, `requests`, `unpricedRequests` | counts |
| `models` | requests per model family |
| `tokens`, `costUsd` | `input`, `write5m`, `write1h`, `read`, `output` (`costUsd` also `total`) |
| `context` | `p50`, `p90`, `max` tokens per request |
| `startingContext` | median first-request context, `main` and `subagent` |
| `byContextSize`, `byKind` | request count and cost |
| `cacheRewrites` | rewrites by session type and reason; cost is the write only |
| `toolResults` | per category: `count`, `characters`, `failed` |

Counting rules: a message id is counted once across all files (resumed and forked sessions repeat entries); all-zero usage entries are ignored; a transcript under a `subagents` folder is a subagent run. A **cache rewrite** is a request after the first, with context above 50,000 tokens, where more than half was written to cache.

Categories: `read`, `shell file read`, `search`, `git`, `git diff/show`, `test`, `build/lint`, `package`, `other shell`, `web`, `mcp`, `other tool`.

## MCP server `aion`

Declared in [plugin.json](../.claude-plugin/plugin.json). Newline-delimited JSON-RPC over stdio. Methods: `initialize`, `ping`, `tools/list`, `tools/call`. Scope is the project from `AION_PROJECT_DIR`, else `CLAUDE_PROJECT_DIR`, else the working directory; tool arguments cannot change it.

### `aion_recall`

| Argument | Type | Meaning |
|---|---|---|
| `handle` | string, required | from the `[aion: …]` marker |
| `from_line`, `to_line` | integer ≥ 1 | line range, inclusive |
| `contains` | string | only lines containing this text, case-sensitive |
| `from_char` | integer ≥ 0 | raw text from this offset, for very long lines; overrides the others |

Returns lines as `N: text`. A result is capped at 20,000 characters and ends with the `from_line` to continue from. For a single longer line it answers with the `from_char` to use.

### `aion_search`

`query` (string, required): case-sensitive text to find in this project's stored originals. Returns up to 10 originals, newest first, each with its handle and up to 5 matching lines.

### `aion_stats`

No arguments. Returns `outputs`, `originalCharacters`, `shownCharacters` for the current project, including expired entries not yet purged.

## Hook

Declared in [hooks/hooks.json](../hooks/hooks.json), 10 s timeout.

| Event | Matcher | Action |
|---|---|---|
| `SessionStart` | all | purge expired originals |
| `PreToolUse` | `Agent`, `Task` | only with `subagentModels`: add `model` to a call that has none; `fork` is left alone |
| `PreToolUse` | `Bash` | only with `wrapFailedCommands`: rewrite a single `test`, `build/lint` or `package` command to `set -o pipefail; <command> 2>&1 \| node … filter -- '<command>'`. No permission decision is returned. Skipped: background runs, commands starting with `cd` |
| `PostToolUse` | `Bash`, `PowerShell`, `Grep` | store the original, return `updatedToolOutput` |

The replacement keeps the tool's own shape: only `stdout` (`Bash`, `PowerShell`) or `content` (`Grep`) changes. Input above 5,000,000 characters is ignored. Skipped: results with `persistedOutputPath`, `interrupted` or `isImage`; `Grep` modes other than `content`. Any error leaves the output unchanged and writes only the error's name to stderr; the exit code stays 0.

## Settings file

`aion.config.json` in the data directory (user), then in the project root. A UTF-8 BOM is accepted.

| Key | Type | Default | Project file may |
|---|---|---|---|
| `enabled` | boolean | true | only turn off |
| `retentionDays` | number > 0 | 7 | only shorten |
| `maxStoreMb` | number > 0 | 200 | only lower (`AION_MAX_STORE_MB` overrides both) |
| `skipCommands` | list of command beginnings | [] | only add |
| `wrapFailedCommands` | boolean | false | only turn off |
| `subagentModels` | agent type pattern → `haiku`, `sonnet`, `opus`, `fable` | {} | only turn off with `{}` |

Invalid JSON, an unknown key or a wrong value turns shortening off until fixed.

## Command classification

A shell command is filtered only if it is one plain command. Allowed wrappers: a leading `cd <dir> &&` and a trailing `2>&1`. Anything else containing `; & | < > \``, a newline or `$(` is rejected.

| Category | Commands (start of the command) |
|---|---|
| `test` | `vitest`, `jest`, `pytest`, `playwright` (also with `npx`); `npm`/`pnpm`/`yarn` `test` or `run test`; `go test`, `cargo test`, `dotnet test`; `python… -m pytest` or `unittest`; `node … --test` |
| `build/lint` | `tsc`, `eslint`; `cargo build`/`check`/`clippy`, `make`, `msbuild`, `gcc`, `g++`, `clang`, `rustc`, `dotnet build`, `cmake`; `npm`/`pnpm`/`yarn` `build`, `lint`, `typecheck` |
| `package` | any other `npm`, `pnpm`, `yarn`, `pip` command; `… run <script>` is not filtered |
| `json` | `gh`, `curl`, `kubectl`, `aws`, `az`, `docker inspect`, or any command asking for JSON output: whitespace between tokens is removed |
| `search` | `rg`, `grep`, `find`, `ls`, `tree`, `Get-ChildItem`, `Select-String`, `dir` |
| `git` | `git`, except `diff` and `show` |

## Filter rules

| Rule | Value |
|---|---|
| Minimum input | 2,000 characters; input containing a NUL byte is skipped |
| Minimum saving | 20% of characters |
| Kept lines | verbatim, original order |
| Omissions | each gap marked `[aion: N line(s) omitted]` |
| Problem lines (not for `search`) | a line matching error, warning, failure, stack and similar patterns is kept, with the 8 lines after it unless one is known noise |
| Repeated runs (`test`, `package`, `build/lint`) | 6 or more consecutive lines that differ only in numbers keep the first and last |
| Search | first 5 matches per file, recognised as `file:line:`; the line numbers left out are listed at the end |

Problem detection is a fixed list of patterns in [compress.ts](../src/filters/compress.ts). A line that matters but matches none of them can be omitted.

### Known limits of the rules

- Rows that differ only in numbers, printed by a test or build command, keep only the first and last.
- A line that matters but matches no problem pattern can be omitted.
- In both cases the omission is counted and the original can be recalled.

## Gateway

| Rule | Value |
|---|---|
| Listen | 127.0.0.1 only, path holds a random secret per start, `Host` must match |
| Routes | `POST /v1/messages`, `POST /v1/messages/count_tokens`, `HEAD /api/hello`; anything else 404 |
| Upstream | `https://api.anthropic.com`, not configurable; TLS verified; redirects not followed |
| Credentials | requires `x-api-key`; forwarded, never stored or logged |
| Rewritten | `tool_result` blocks of the last user message, then the same bytes on every later request |
| Refused | a request whose earlier rewrite cannot be reproduced exactly (400); ledger unreadable (500) |
| Request size | up to 40,000,000 bytes |
| `--clear-old-tool-results` | adds `clear_tool_uses_20250919` with `clear_at_least` 20,000 tokens and the `context-management-2025-06-27` header, unless the client set that edit |
| `--backend…` | prose of 8,000 to 200,000 characters from listed tools; never shell, search, read or edit tools; kept if the summary is under 60% of the size; 30 s timeout |

## Storage

### Data directory

| Condition | Location |
|---|---|
| `AION_DATA_DIR` set | that path |
| Windows | `%LOCALAPPDATA%\aion` |
| macOS | `~/Library/Application Support/aion` |
| other | `$XDG_DATA_HOME/aion`, else `~/.local/share/aion` |

The hook, the MCP server and the CLI must see the same value.

### Files

- `key`: 32 random bytes, created once
- `store.db` (SQLite, WAL mode): tables `original`, `ledger` (gateway rewrites, 30 days) and `audit` (last 10,000 actions, no content)

`handle` = first 32 hex characters of HMAC-SHA-256(key, text). `project` = first 32 hex characters of SHA-256 of the real project path, lower-cased on Windows and macOS. Retention is 7 days; saving identical output again extends it. Above 200 MB (`AION_MAX_STORE_MB`) the oldest originals are dropped.

## Environment variables

| Variable | Used by |
|---|---|
| `AION_DATA_DIR` | hook, MCP server, `aion` |
| `AION_MAX_STORE_MB` | store size limit |
| `AION_PROJECT_DIR` | MCP server (set in `.claude-plugin/plugin.json`) |
| `CLAUDE_PROJECT_DIR` | hook, MCP server |
| `CLAUDE_CONFIG_DIR` | `aion-report` default folder |
| `LOCALAPPDATA`, `XDG_DATA_HOME` | data directory |
