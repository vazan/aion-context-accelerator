# AION context report

A local report of where your Claude Code tokens and API-equivalent cost go. It reads the session transcripts on your machine, makes no network calls, changes nothing, and prints only numbers and fixed category names. No prompts, code, commands, paths or project names.

The project began as a context compression layer. Measurement showed little to gain from that (see [findings](docs/07-m0-findings.md)), so it is now this report.

## Use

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

To remove it, delete this folder. It stores nothing elsewhere.

## Reading the numbers

- Dollar figures are list-price estimates from the table in [src/pricing.ts](src/pricing.ts). A subscription does not charge or count this way.
- The transcript format is undocumented and can change with any Claude Code release.
- Long context written again after idle time means the cached copy expired or was lost.
- Tool result sizes are characters, not tokens.

## Status

`pnpm test` passed on Windows x64, Ubuntu x64 and Alpine x64 with Node 22; the Linux runs used the output compiled on Windows. macOS, ARM64 and Node 24 are untested; the [CI workflow](.github/workflows/ci.yml) covers them but has never run. Nothing is published.

Apache-2.0. No runtime dependencies; TypeScript (Apache-2.0) and @types/node (MIT) are used to build.

## Design history

[Upstream audit](docs/01-upstream-audit.md), [specification of the unbuilt accelerator](docs/02-specification.md), [threat model](docs/03-threat-model.md), [plan](docs/04-plan.md), [benchmark protocol](docs/05-benchmark-protocol.md), [operations](docs/06-operations.md), [findings](docs/07-m0-findings.md), [state](docs/state/EXECUTION-STATE.json).
