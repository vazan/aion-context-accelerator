# AION Context Accelerator

Two local tools for Claude Code, with no network calls and no telemetry:

- **aion-context** (plugin): shortens noisy command output before Claude reads it and keeps the original recoverable.
- **aion-report**: shows where your tokens and API-equivalent cost go.

On the operator's own sessions, tool-output compression was estimated to save at most about 6% of API-equivalent cost ([findings](docs/07-m0-findings.md)). No saving has been measured with the plugin.

## Plugin

```sh
pnpm install --frozen-lockfile
pnpm run build
claude --plugin-dir /path/to/this/folder
```

`--plugin-dir` loads it for that session only; nothing is added to your settings.

What it shortens: successful single commands (tests, package installs, builds, git status and similar, shell searches) and `Grep` content results, of at least 2,000 characters and only when at least 20% smaller. Lines that report a problem are kept verbatim, and every omission is counted. Claude gets the original back with the `aion_recall` tool.

What it never touches: file reads, diffs, chained or piped commands, failed commands (Claude Code does not allow replacing them), output above 30,000 characters (already previewed by Claude Code), and anything that looks like a secret. Secret detection is incomplete.

Originals are kept 7 days in `%LOCALAPPDATA%\aion`, `~/Library/Application Support/aion` or `~/.local/share/aion`, unencrypted. `node dist/aion.js stats` shows totals; `node dist/aion.js purge --all` deletes them, which cannot be undone.

## Report

A local report of where your Claude Code tokens and API-equivalent cost go. It reads the session transcripts on your machine, makes no network calls, changes nothing, and prints only numbers and fixed category names. No prompts, code, commands, paths or project names.

Needs Node 22.17 or later and pnpm, on Windows, Linux or macOS.

```sh
pnpm install --frozen-lockfile
pnpm run build
node dist/cli.js
```

| Option | Effect |
|---|---|
| `--since 14` | only the last 14 days |
| `--exclude name` | skip project folders whose name contains `name`; may repeat |
| `--dir path` | another transcript folder (default `$CLAUDE_CONFIG_DIR/projects` or `~/.claude/projects`) |
| `--json` | machine-readable output |

The report stores nothing.

## Reading the numbers

- Dollar figures are list-price estimates from the table in [src/pricing.ts](src/pricing.ts). A subscription does not charge or count this way.
- The transcript format is undocumented and can change with any Claude Code release.
- Long context written again after idle time means the cached copy expired or was lost.
- Tool result sizes are characters, not tokens.

## Status

| System | Node | Checked |
|---|---|---|
| Linux x64, Debian bookworm (Docker) | 22, 24 | clean install, type-check, 24 tests, build |
| Windows x64 | 22 | type-check, 24 tests, build, plugin in a real Claude Code 2.1.358 session |
| macOS, ARM64, Node 24 on Windows | | not tested |

Repeat the Linux check with [test.Dockerfile](test.Dockerfile). The [CI workflow](.github/workflows/ci.yml) is manual and has never run (GitHub Actions billing limit). Nothing is published as a package.

Apache-2.0. No runtime dependencies; TypeScript (Apache-2.0) and @types/node (MIT) are used to build.

## Design history

[Upstream audit](docs/01-upstream-audit.md), [specification](docs/02-specification.md), [threat model](docs/03-threat-model.md), [plan](docs/04-plan.md), [benchmark protocol](docs/05-benchmark-protocol.md), [operations](docs/06-operations.md), [findings](docs/07-m0-findings.md), [state](docs/state/EXECUTION-STATE.json).
