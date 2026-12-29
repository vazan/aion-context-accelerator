# 05. Benchmark protocol (ACA-11)

> Describes the accelerator that is **not being built** (D6). Kept for reference.

No benchmark has been run. There is no evidence of savings yet.

## Arms

| Arm | Setup |
|---|---|
| A | Native Claude Code, its own compaction and large-output handling on |
| B | A + AION hooks and MCP |
| C | A + B + wrapper (PreToolUse) |
| D | Gateway pass-through (isolates the cost of using a gateway, F9) |
| E | D + transform |

Third-party comparators (RTK, Vachi) are optional, need operator approval, and must respect their terms.

Pinned per run: model ID, Claude Code version, AION commit, OS, effort, thinking settings, task budget, config. Arms are interleaved in random order with isolated working copies and empty stores, and cache cold at start.

## Tasks

Long-session software tasks (multi-step fixes, refactors, debugging with noisy logs), plus short tasks as a control where no saving is expected. Acceptance is a hidden script written before any run and never visible to the agent. Split: development set for tuning, holdout frozen by hash before M2 tuning ends and run once per release candidate.

## Metrics

Per run: uncached input, cache write (5 m, 1 h), cache read, output tokens; dollar-equivalent from a versioned price table; requests; compression calls and time; recall calls and recalled tokens; time to first token (arms D, E; others via OpenTelemetry if available); wall-clock; success; false completion (claims done, hidden check fails).

Filter level: recall = must-keep facts retained / all; precision = retained lines annotated relevant / retained. Retrieval: fraction of recalls that returned the needed content.

Usage comes from the provider's `usage` fields, not from AION's estimates. **Primary outcome: total input-side cost per successful task, failed runs' cost included.**

## Decision rule

Fixed before the holdout run:
1. **Veto:** any protected-content loss, or any protocol error caused by AION.
2. **Correctness:** success rate non-inferior to A: lower bound of the 95% interval of (arm − A) above −5 points. False completion not higher.
3. **Savings:** median paired cost ratio with 95% bootstrap interval. "Saves" only if the interval excludes 1.

A pilot (about 10 tasks × 3 repeats) estimates variance and sets the sample size. A 5-point non-inferiority claim can need hundreds of paired runs; if the budget (D5) does not allow it, the report says "correctness not established".

## Evidence

`bench/evidence/<run-id>/`: manifest, task hashes, per-request usage, transcripts (redacted, local only), acceptance output, analysis script and its result. Failed and aborted runs are kept and reported.

## Reporting limits

Dollar figures are API-equivalent estimates, not subscription savings; how plan limits weight cache reads and writes is not something this project knows. No Vachi comparison without running both under this protocol.
