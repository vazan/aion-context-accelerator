# Traceability

Update a row only with evidence that exists.

**2026-12-29, completion pass (version 0.5.0):**

| Requirement | State | Not done, and why |
|---|---|---|
| ACA-02 | folders with a tested import direction | separate pnpm packages: deliberately not, a plugin cannot resolve workspace packages without an install step (D8) |
| ACA-03 | gateway: pass-through and ledger rewrite; tested against a fake upstream and with Claude Code 2.1.358 | never run against the real API (needs a paid API key); Anthropic Messages only |
| ACA-04 | git, package, test, build, search, JSON filters; wrapper for failed commands | optional lossy backend (fake server only). Chains and pipes left alone: even generic noise rules on them would remove only about 0.4% of tool result characters |
| ACA-05 | store with expiry, size limit, purge, recall | states compressed, recalled, pinned, expired; dependency tracking not built: it only guards client-side eviction, which is not done (F1) |
| ACA-06 | nothing is rewritten once sent; cache rewrites reported by `aion-report` | no client-side eviction; opt-in server-side clearing, untested on the real API |
| ACA-08 | hook, MCP (recall, search, stats), opt-in wrapping hook (tried in Claude Code on Windows), layered settings, doctor; install and removal verified in a temporary profile on Windows | not tried with Claude Code on Linux or macOS |
| ACA-11 | offline replay: 0.16% of tool result characters on the operator's transcripts | synthetic A/B with the Claude CLI, 100 runs ([08](../08-benchmark.md)); no long sessions or real repositories |
| ACA-12 | secret pass-through, audit log, loopback and one upstream, tests pass with network off (Linux) | store not encrypted; detection incomplete |
| ACA-13 | bundle, `pnpm pack`, LICENSE, NOTICE, SBOM | publishing (needs approval) |
| PLAT | Windows x64, Linux x64 | macOS, ARM64 untested; GitHub CI blocked by billing |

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
