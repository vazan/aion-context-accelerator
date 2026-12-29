# 06. Install, rollback, distribution

> Design target. Partly built: see [traceability](state/TRACEABILITY.md) for what exists and what does not.

**Design only.** The commands below do not exist yet.

## Prerequisites

Node ≥ 24 LTS, pnpm (development only), Claude Code (minimum version set in M0). Linux, Windows, macOS; see spec §10.

## Install (planned)

1. `npm install -g <package>` — name not yet chosen or checked.
2. `aion doctor` — checks Node, SQLite FTS5, data directory and permissions, Claude Code version.
3. Add the plugin from the local package through Claude Code's plugin mechanism.
4. Restart Claude Code.

Same steps on all three systems; only the data directory differs.

## Gateway (planned, opt-in)

Run `aion gateway`, then set `ANTHROPIC_BASE_URL` for that shell only.

PowerShell:

```powershell
$env:ANTHROPIC_BASE_URL = "http://127.0.0.1:8787"
```

Linux and macOS:

```sh
export ANTHROPIC_BASE_URL=http://127.0.0.1:8787
```

## Rollback

| Step | Action |
|---|---|
| Finish first | End running sessions, above all with transform on: switching mid-session changes history and drops thinking |
| Gateway | Unset `ANTHROPIC_BASE_URL`, stop `aion gateway` |
| Plugin | Disable or remove it in Claude Code |
| Package | `npm uninstall -g <package>` |
| Data | `aion purge --all` before uninstalling, or delete the data directory. Irreversible: originals are gone and old handles stop resolving |

If AION is broken, hooks fail open; disabling the plugin needs no AION code. Schema migrations back up the database first; a newer database is refused by an older binary rather than rewritten.

## License and attribution

Project: Apache-2.0. `LICENSE` and `NOTICE` are added in M1. No upstream code is in the project today.

Allowed dependency licenses: MIT, Apache-2.0, BSD-2/3, ISC, 0BSD. Anything else needs a recorded decision. AGPL, ELv2, BUSL and unlicensed code are rejected.

Planned direct dependencies (versions seen 2026-12-29, to be re-verified with their transitive trees when the lockfile exists):

| Package | Version | License | Use |
|---|---|---|---|
| @modelcontextprotocol/sdk | 1.32.3 | MIT | MCP server |
| zod | 4.6.7 | MIT | validation |
| typescript | 7.1.2 | Apache-2.0 (not re-checked) | build |
| vitest | 5.1.2 | MIT | tests |

SQLite comes from Node (public domain). Publishing, public repositories, pushes and releases require the operator's explicit approval.
