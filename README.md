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

| System | Node | Checked |
|---|---|---|
| Linux x64, Debian bookworm (Docker) | 22, 24 | clean install, type-check, 11 tests, build |
| Windows x64 | 22 | fresh clone: install, type-check, 11 tests, build |
| Alpine x64 (Docker) | 22 | 11 tests, on output compiled on Windows |
| macOS, ARM64, Node 24 on Windows | | not tested |

Repeat the Linux check with [test.Dockerfile](test.Dockerfile). The [CI workflow](.github/workflows/ci.yml) is manual and has never run (GitHub Actions billing limit). Nothing is published as a package.

Apache-2.0. No runtime dependencies; TypeScript (Apache-2.0) and @types/node (MIT) are used to build.

## Design history

[Upstream audit](docs/01-upstream-audit.md), [specification of the unbuilt accelerator](docs/02-specification.md), [threat model](docs/03-threat-model.md), [plan](docs/04-plan.md), [benchmark protocol](docs/05-benchmark-protocol.md), [operations](docs/06-operations.md), [findings](docs/07-m0-findings.md), [state](docs/state/EXECUTION-STATE.json).
