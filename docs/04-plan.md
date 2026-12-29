# 04. Dependency graph, milestones, acceptance criteria

> **2026-12-29: scope reduced (D6) to a local usage report.** Implementation later resumed for hooks and MCP (parts of M1–M4): see [traceability](state/TRACEABILITY.md).

## Decisions needed from the operator

| ID | Question | Recommendation | Blocks |
|---|---|---|---|
| D1 | Hooks and MCP first, gateway second? | Yes: no credential handling, no history rewriting | M2 |
| D2 | Allow subscription (OAuth) pass-through in the gateway? | No for 1.0, until Anthropic confirms (F7, F8) | subscription mode only |
| D3 | Require Node ≥ 24? (this machine has 22.17.1) | Yes | M1 |
| D4 | May AionNexus code be reused under Apache-2.0? | Owner to state terms; spec does not depend on it | nothing |
| D5 | Budget and model for benchmark API runs | Set before M6 | M6 |
| D6 | Measured ceiling for tool-output compression is about 6% ([07](07-m0-findings.md)). Build as scoped, investigate file reads first, or stop? | Investigated 2026-12-29: reads stay protected. Context length measured: current defaults already cap it. Open: build at a 3–6% target, a usage report only, or stop | M1 |

**Answered 2026-12-29:** D1 yes. D2 no for 1.0. D3–D6 open.

## Milestones

```mermaid
graph TD
  M0[M0 Spikes and baseline] --> M1[M1 Skeleton, protocol, storage]
  M1 --> M2[M2 Filters]
  M1 --> M3[M3 Context, policy, security core]
  M2 --> M4[M4 Plugin: hooks and MCP]
  M3 --> M4
  M3 --> M5[M5 Gateway: pass-through, then transform]
  M2 --> M5
  M0 --> M6H[M6a Frozen holdout and harness]
  M4 --> M6[M6b Benchmarks]
  M5 --> M6
  M6H --> M6
  M6 --> M7[M7 Distribution]
```

| M | Content | Exit |
|---|---|---|
| M0 | Spikes: hook payload shapes, large-output behavior, `node:sqlite` FTS5 per OS, hook latency. Measure tool-output share of cost on consented sessions | Findings recorded; target restated or kept with reason |
| M1 | Workspace, CI matrix, `protocol`, `storage`, LICENSE, NOTICE | ACA-02 |
| M2 | Filters and corpus | ACA-04 |
| M3 | Page model, protection, secrets, retention, cache calculator | ACA-05, ACA-06 |
| M4 | Plugin, `aion` CLI, install and rollback | ACA-08 |
| M5 | Gateway | ACA-03 |
| M6 | Holdout frozen **before** filters are tuned; then runs | ACA-11 |
| M7 | Packaging, SBOM, docs. Publishing needs explicit approval | ACA-13 |

ACA-12 and platform tests (PLAT) apply to every milestone.

## Acceptance criteria and negative tests

### ACA-01 Upstream research
- AC: every named project has revision, license, architecture and reuse verdict.
- Negative: CI fails if a file matches content from a no-code upstream or a dependency has a non-allowlisted license.
- Status: audit written; CI check not built. Transitive and model-weight licenses open.

### ACA-02 Standalone TypeScript architecture
- AC: clean clone builds and tests with `pnpm install --frozen-lockfile`; package graph matches spec §3.
- Negative: a forbidden import direction or cycle fails CI; build with no network after fetch succeeds; no native compilation step.

### ACA-03 Local gateway
- AC: against a fake upstream, request and response bytes are identical in pass-through; SSE order and pings preserved; cancel reaches upstream within 1 s; upstream errors unchanged.
- Negative: non-loopback bind without flag refused; wrong `Host`, missing secret, unknown path rejected; redirect not followed; upstream reset mid-stream never produces a fake `message_stop`; subscription token refused while D2 is no.
- AC (transform): with `prefix_mismatch_behavior: "error"`, a 30-turn tool-using session with thinking has zero 400s, including after gateway restart.
- Negative: deleted or corrupted ledger leads to refusal, not silent divergence.

### ACA-04 Tool output compression
- AC: on the corpus, 100% of annotated must-keep lines present verbatim; originals recover byte-identical; same input gives same output on all tier 1 targets.
- Negative: unknown format, binary, UTF-16, output below floor, secret-bearing output → unchanged; output never larger; disk full → unchanged; a fake marker in input does not resolve.

### ACA-05 Virtual context paging
- AC: identical content stored once; illegal state transitions rejected; recall returns exact ranges; protected observations never leave `RESIDENT`.
- Negative: recall across projects denied; expired handle gives an explicit "expired", never empty success; concurrent writers from two sessions lose nothing; kill during write leaves a consistent DB.

### ACA-06 Cache-aware optimization
- AC: calculator matches spec §8 table; no eviction with unknown model or warm cache below break-even; compressed content is byte-stable across turns.
- Negative: a test that changes an already-sent block must fail; no added `cache_control`, no keep-alive requests observed.

### ACA-08 Claude Code integration
- AC: install, use and uninstall on each tier 1 OS with a real Claude Code version that is recorded; `claude plugin validate` passes; `Bash`, `PowerShell`, `Grep`, `Glob` results replaced in valid shape.
- Negative: hook crash, timeout, locked DB or malformed payload → original output, session continues; denied command stays denied with wrapping on; uninstall leaves settings byte-identical.

### ACA-11 Independent benchmarks
- AC: protocol in [05](05-benchmark-protocol.md) executed; raw evidence reproduces every reported number.
- Negative: report generation fails on model or version mismatch between arms, a changed holdout hash, or missing runs.

### ACA-12 Security and privacy
- AC: every test in the [threat table](03-threat-model.md) passes; suite runs with egress denied.
- Negative: canary secrets found anywhere on disk or in logs fails the build.

### ACA-13 Open source distribution
- AC: Apache-2.0 LICENSE, NOTICE, SBOM and attribution shipped; two builds from one commit give identical package contents; works with no account.
- Negative: CI fails on non-allowlisted license, any telemetry endpoint, any usage cap, or files outside the package allowlist. No publish job runs without manual approval.

### PLAT Linux, Windows, macOS compatibility
- AC: full suite green on every tier 1 target; a database written on one OS opens on another; install and rollback documented and tested per OS.
- Negative: paths with spaces and non-ASCII; CRLF and UTF-16 fixtures; no Git Bash on Windows; data directory on a network drive refused; broad file permissions detected.

IDs ACA-07, 09 and 10 are not in the selected requirements and are not specified.
