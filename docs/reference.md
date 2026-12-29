# Reference

## `aion`

| Command | Effect | Exit |
|---|---|---|
| `aion stats` | JSON totals for all projects, and the data directory | 0 |
| `aion recall <handle>` | writes the original to stdout; project = current folder | 0, or 1 if not found or expired |
| `aion purge` | deletes expired originals | 0 |
| `aion purge --all` | deletes every original | 0 |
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

Returns lines as `N: text`. A result is capped at 20,000 characters and ends with the `from_line` to continue from. A single line longer than that cannot be returned by this tool; use `aion recall`.

### `aion_stats`

No arguments. Returns `outputs`, `originalCharacters`, `shownCharacters` for the current project, including expired entries not yet purged.

## Hook

Declared in [hooks/hooks.json](../hooks/hooks.json), 10 s timeout.

| Event | Matcher | Action |
|---|---|---|
| `SessionStart` | all | purge expired originals |
| `PostToolUse` | `Bash`, `PowerShell`, `Grep` | store the original, return `updatedToolOutput` |

The replacement keeps the tool's own shape: only `stdout` (`Bash`, `PowerShell`) or `content` (`Grep`) changes. Input above 5,000,000 characters is ignored. Skipped: results with `persistedOutputPath`, `interrupted` or `isImage`; `Grep` modes other than `content`. Any error leaves the output unchanged and writes only the error's name to stderr; the exit code stays 0.

## Command classification

A shell command is filtered only if it is one plain command. Allowed wrappers: a leading `cd <dir> &&` and a trailing `2>&1`. Anything else containing `; & | < > \``, a newline or `$(` is rejected.

| Category | Commands (start of the command) |
|---|---|
| `test` | `vitest`, `jest`, `pytest`, `playwright` (also with `npx`); `npm`/`pnpm`/`yarn` `test` or `run test`; `go test`, `cargo test`, `dotnet test`; `python… -m pytest` or `unittest`; `node … --test` |
| `build/lint` | `tsc`, `eslint`; `cargo build`/`check`/`clippy`, `make`, `msbuild`, `gcc`, `g++`, `clang`, `rustc`, `dotnet build`, `cmake`; `npm`/`pnpm`/`yarn` `build`, `lint`, `typecheck` |
| `package` | **any other** `npm`, `pnpm`, `yarn`, `pip` command, including `npm run <script>` |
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
| Search | first 5 matches per file, recognised as `file:line:` or `file-line-` |

Problem detection is a fixed list of patterns in [compress.ts](../src/filters/compress.ts). A line that matters but matches none of them can be omitted.

### Known limits of the rules

- **Search** treats `name-123-rest` like a match line. A listing of dated or numbered file names (`find` on `logs/app-2026-01-01.log …`) can be cut to 5 entries.
- **Repeated runs** can hide data: a script run through `npm run` that prints rows differing only in numbers keeps only the first and last row.
- In both cases the omission is counted and the original can be recalled.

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
- `store.db` (SQLite, WAL mode): table `original(project, handle, text, tool, shown, created, expires)`, primary key `(project, handle)`

`handle` = first 32 hex characters of HMAC-SHA-256(key, text). `project` = first 32 hex characters of SHA-256 of the real project path, lower-cased on Windows and macOS. Retention is 7 days; saving identical output again extends it. There is no size limit.

## Environment variables

| Variable | Used by |
|---|---|
| `AION_DATA_DIR` | hook, MCP server, `aion` |
| `AION_PROJECT_DIR` | MCP server (set in `.claude-plugin/plugin.json`) |
| `CLAUDE_PROJECT_DIR` | hook, MCP server |
| `CLAUDE_CONFIG_DIR` | `aion-report` default folder |
| `LOCALAPPDATA`, `XDG_DATA_HOME` | data directory |
