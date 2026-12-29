# Traceability

Update a row only with evidence that exists.

**2026-12-29, later:** the operator asked to continue implementation. Built:

| Requirement | State | Gaps |
|---|---|---|
| ACA-02 | modules as folders with a tested import direction | not separate pnpm packages |
| ACA-04 | git, package, test, build and search filters | no JSON filter; diffs never touched |
| ACA-05 | keyed, project-scoped SQLite store with expiry and purge | no page states, dependency tracking, size cap |
| ACA-08 | plugin: PostToolUse hook, MCP recall, loaded with `--plugin-dir` and exercised in Claude Code 2.1.358 on Windows | no command wrapper; not tried on Linux or macOS in Claude Code |
| ACA-12 | secret pass-through, no network imports, fail open | no audit log; egress not tested with network blocked |
| ACA-03, 06, 11 | not built | gateway, cache policy, benchmarks |

Earlier entry: **2026-12-29:** scope reduced (D6). ACA-03 to ACA-06, ACA-08 and ACA-11 are dropped. What exists:

| Delivered | Evidence |
|---|---|
| Usage report (`src/`), read-only, numbers only | 11 tests pass on Windows, Ubuntu, Alpine x64 (Node 22); run on the operator's transcripts |
| No network, no telemetry | by inspection of `src/`: no network module imported; not tested with egress blocked |
| Apache-2.0, no runtime dependencies | `LICENSE`, `package.json`, `pnpm-lock.yaml` |
| macOS, ARM64 | untested |

| Requirement | Specified in | Milestone | Implementation | Verification | State |
|---|---|---|---|---|---|
| ACA-01 Research | 01 | — | n/a | revisions and licenses read via API 2026-12-29 | audit done; transitive and weight licenses open |
| ACA-02 Architecture | 02 §3 | M1 | none | none | specified |
| ACA-03 Gateway | 02 §5 | M5 | none | none | specified |
| ACA-04 Compression | 02 §7 | M2 | none | none | specified |
| ACA-05 Paging | 02 §2, §4 | M3 | none | none | specified; history eviction limited by F1 |
| ACA-06 Cache | 02 §8 | M3 | none | none | specified |
| ACA-08 Claude Code | 02 §6 | M4 | probes only | [07](../07-m0-findings.md), Windows | specified; hook behavior probed |
| ACA-11 Benchmarks | 05 | M6 | none | none | protocol only |
| ACA-12 Security | 03 | all | none | none | specified |
| ACA-13 Distribution | 06 | M7 | none | none | specified |
| PLAT Linux/Windows/macOS | 02 §10 | all | none | none | specified |

Acceptance criteria and negative tests per requirement: [04](../04-plan.md).
