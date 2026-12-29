# AION Context Accelerator

Local tools for Claude Code, with no telemetry and no runtime dependencies. Only the optional gateway opens a connection:

| Tool | What it does |
|---|---|
| **Plugin** `aion-context` | Shortens noisy command output before the model reads it, and keeps the original for 7 days so it can be recalled |
| **Gateway** `aion gateway` | Optional loopback proxy for API-key sessions; shortens new tool results, including failed commands. Opt-in: server-side clearing of old results, summaries by your own model server |
| **Routing** (off by default) | Runs subagents on the model you choose per type: [measured](docs/09-routing.md) as the larger lever, about 19% to 29% on one operator's history, quality on long tasks not measured |
| **Report** `aion-report` | Shows where your Claude Code tokens and API-equivalent cost go, from the transcripts on your machine |

**Expect very little from the plugin.** Replayed offline over the operator's own transcripts (21,412 tool results), the filters would have removed **0.16% of tool result characters**: 68.5% of those characters come from chained or piped commands and 25% from file reads, both left alone on purpose. Run `node dist/aion.js replay` to measure your own ([findings](docs/07-m0-findings.md)). In a [synthetic A/B test](docs/08-benchmark.md) answers stayed correct and cost fell where a filter applied, but it applied to none of the sessions where Claude chose its own command.

## Quick start

Needs Node 22.17 or later and pnpm.

```sh
pnpm install --frozen-lockfile
pnpm run build
```

Usage report:

```sh
node dist/cli.js --since 14
```

Plugin, installed (undo with `claude plugin uninstall aion-context@aion`):

```sh
pnpm run bundle
claude plugin marketplace add "/path/to/this/folder/release"
claude plugin install aion-context@aion
```

Plugin, for one session only (run from the project you want to work in):

```sh
claude --plugin-dir "/path/to/this/folder"
```

## Documentation

| Page | Content |
|---|---|
| [User guide](docs/user-guide.md) | Install, use, remove, troubleshoot |
| [Reference](docs/reference.md) | Commands, MCP tools, hook behavior, filter rules, storage, report fields |
| [Architecture](docs/architecture.md) | Modules, data flow, design rules |
| [Security and privacy](docs/security.md) | What is stored, what is protected, known gaps |
| [Development](docs/development.md) | Build, test, extend |
| [Documentation index](docs/README.md) | All pages, including the design history |

## Status

Version 0.6.0. Not published as a package.

| System | Node | Checked |
|---|---|---|
| Windows x64 | 22 | type-check, 45 tests, build; plugin install and removal; plugin and gateway with Claude Code 2.1.358 (gateway against a local fake API) |
| Linux x64, Debian bookworm (Docker) | 22, 24 | clean install, type-check, 45 tests, build; tests again with the network off |
| macOS, ARM64, Node 24 on Windows | | not tested |

Repeat the Linux check with [test.Dockerfile](test.Dockerfile). The [CI workflow](.github/workflows/ci.yml) is manual and has never run (GitHub Actions billing limit).

Apache-2.0. TypeScript (Apache-2.0) and @types/node (MIT) are used to build.
