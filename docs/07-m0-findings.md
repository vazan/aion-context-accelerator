# 07. M0 findings

Run 2026-12-29. Decisions applied: D1 (hooks and MCP first) yes; D2 (subscription pass-through) off for 1.0.

Environment: Windows 11 x64, Node 22.17.1, Claude Code 2.1.358, probe model `claude-haiku-5-5`. Scripts and sanitized payload fixtures: [spikes/m0](../spikes/m0/). Hook behavior was observed on Windows only.

## Hook behavior (observed)

| # | Finding | Consequence |
|---|---|---|
| M1 | `updatedToolOutput` reached the model for `Bash`, `PowerShell`, `Grep`, `Glob` when the shape matched | L1 works for these four |
| M2 | A wrongly shaped value was ignored and the model got the original, with nothing in the stream to say so | Validate shapes; test each Claude Code release |
| M3 | A failed `Bash` call fired `PostToolUseFailure` with `error: "Exit code 3\n…"`, no `tool_response` | Confirms F5 |
| M4 | A 69,000-byte output arrived as the first 30,000 characters plus `persistedOutputPath` and `persistedOutputSize` | Filter the file, not `stdout` |
| M5 | Replacing `stdout` of a large result changed the 2 KB preview; the `<persisted-output>` wrapper and file path stayed | Our output must fit the preview, about 2 KB, or the rest is cut |
| M6 | The session transcript stored the **replaced** output | For small outputs the AION store is the only copy of the original |
| M7 | Payloads carry `transcript_path`, `model`, `context_window.context_window_size`; no usage counts | Usage must be read from the transcript |

Shapes: `Bash` `{stdout, stderr, interrupted, isImage, noOutputExpected}`; `PowerShell` `{stdout, stderr, interrupted, isImage}`; `Grep` `{mode, numFiles, filenames, content, numLines, totalLines}` (content mode only was probed); `Glob` `{filenames, durationMs, numFiles, truncated, totalMatches, countIsComplete}`.

M5 changes the design: for large outputs Claude Code already shows only about 2 KB, so compression there saves nothing over native behavior. Its value is choosing **better** lines for the same space. Savings must come from outputs below 30,000 characters.

Not probed: `files_with_matches` and `count` Grep modes, MCP tool results, interrupted and background commands.

## SQLite FTS5 with trigram (observed)

| System | Node | SQLite | Result |
|---|---|---|---|
| Windows x64 | 22.17.1 | 3.50.0 | works |
| WSL Ubuntu x64 | 22.22.1 | 3.46.1 | works |
| Alpine x64 (musl, container) | 22.24.0 | 3.54.1 | works |

Search text containing `/` is a syntax error unless quoted; all queries must be quoted as FTS5 strings. Not tested: Node 24, macOS, Linux arm64, Windows arm64.

## Hook latency (Windows x64, 40 runs each)

| Case | p50 | p95 |
|---|---|---|
| Bare `node -e 0` | 39 ms | 41 ms |
| Hook that hashes and stores 2 KB | 65 ms | 75 ms |
| 70 KB | 66 ms | 71 ms |
| 1 MB | 80 ms | 91 ms |

No filtering is included. Budget for M4: p95 under 150 ms per matched call.

## Tool-output share (operator's sessions, measured with consent)

Script: [share-weighted.mjs](../spikes/m0/share-weighted.mjs). 180 transcripts (main sessions and subagents) in 19 projects, this project and the probes excluded; 62 had 30 or more requests. Only aggregates were printed.

**Cost mix** (API list prices, not subscription usage): cache reads 51%, cache writes 30%, output 19%, uncached input under 0.1%.

**Tool results**, 61.0M characters:

| Class | Share | Compressible under spec §7 |
|---|---|---|
| File reads through the shell | 39.6% | no, protected |
| `Read` | 25.2% | no, protected |
| `Grep`/`Glob`/shell search | 12.5% | yes |
| Other shell | 12.5% | unclassified, counted as no |
| git, except diff and show | 4.0% | yes |
| diff and show | 1.8% | no |
| MCP, compiler, test, package | 1.8% | yes |
| Everything else | 2.6% | no |

Eligible (compressible class, successful, at least 2,000 characters, not already previewed): **14.4%** of tool-result characters. Weighted by how many later requests carry it, eligible content is **7.8%** of conversation characters in context. Failed calls are only 1.1%, so the wrapper has little to gain here. Identical repeated results within one context are 0.1%, so deduplication has nothing to gain. Single reads of 20,000 characters or more are 23.6%.

**Ceiling.** 7.8% of context × 81% input-side cost = **6.3%** of total cost if eligible content were removed entirely, and about **4%** at an assumed 70% compression. System prompt and tool definitions are not in the denominator, which makes the real share lower. Counting all unclassified shell output as eligible would at most roughly double it (extrapolated, not measured).

Limits: one operator; shell commands classified by pattern on the first command; characters stand in for tokens; second-order effects such as later compaction are not modelled.

**Verdict: the 50% target is not supported for this workload by compressing tool output.** Restated target for ingest compression: 3–6% of API-equivalent cost, to be confirmed or rejected by the benchmark. 50% stays an unproven aspiration that would need a different lever.

## File reads (D6 investigation)

Script: [reads.mjs](../spikes/m0/reads.mjs), same 180 transcripts, aggregates only. File reads here are `Read` plus shell commands that start with `cat`, `head`, `tail`, `sed -n` or similar: 37.9M characters.

| Measure | Value |
|---|---|
| File reads as share of conversation characters carried in context | 28.8% |
| Reads of 8,000 characters or more | 16.4% |
| Of those, not edited later (shell reads are all counted as not edited, so this is high) | 12.6% |
| `Read` characters: documentation / code | 51% / 47% |
| `Read` characters never followed by an edit of that file | 80% |
| `Read` characters from a path already read in the same context | 17% |
| File-read characters in runs of 8 or more lines the context already held | 4.1% (1.6% of carried context) |

**Deduplication** is lossless but small: at most about 1.3% of cost (1.6% × 81%).

**Outlining large unedited reads** has a ceiling of about 10% of cost (12.6% × 81%) if they vanished entirely, about 5% if halved. Both ignore the price of reading again: each extra request re-reads the whole cached context. It is also lossy, on text the model explicitly asked for. "Not edited" does not mean "not needed".

**Probe:** `updatedToolOutput` does replace a `Read` result (shape `{type, file:{filePath, content, numLines, startLine, totalLines}}`), and a following `Edit` still succeeded, because it checks the file on disk. So a model could edit from a reduced view it never fully saw.

**Conclusion:** do not add lossy read compression. Reads stay protected. Line-level deduplication is not worth its risk at this size. Tool compression plus an optimistic read lever stays near 10% of API-equivalent cost, far from 50%.

## Context length (D6 investigation)

Script: [context.mjs](../spikes/m0/context.mjs), same transcripts. Set `CURRENT_ONLY=1` for the second column. Costs are API list-price estimates, not plan usage.

| Measure | All requests | Claude Code ≥ 2.1.334 only |
|---|---|---|
| Requests | 16,212 | 6,536 (36.8% of all cost) |
| Context per request, p50 / p90 / max | 301k / 818k / 967k | 189k / 308k / 367k |
| Cost from requests above 400k | 50.2% | none |
| Cost from subagents | 30.4% | 82.7% |
| First-request context, median main / subagent | 84k / 50k | 94k / 50k |
| Starting context as share of all context tokens | 18.2% | 33.2% |

**The largest lever is already on.** Version 2.1.334 lowered the default compaction window on 1M models to about 400k ([model config](https://code.claude.com/docs/en/model-config)). Older versions account for 63% of all recorded cost, and 79% of theirs was above 400k.

**Compacting earlier than the current default does not pay** on current-version requests: simulated net effect at 500k / 300k / 200k / 150k is 0 / −0.5 / −4.2 / −13.2%, and worse if work must be read back afterwards (50k assumed: 0 / −5 / −24 / −245%). On the full history the same simulation showed up to 24% saved, which is what the new default now provides.

**Cache rewrites after idle time** are about 21% of current-version cost. The largest group is subagents on the 5-minute cache idle for 5–60 minutes (13.7%). Moving **all** subagents to the 1-hour cache would cost 3.1% **more** in simulation, because every write becomes dearer. A per-agent `cacheTtl` for agents known to wait was not evaluated.

Limits: one operator; the current-version sample has only 9 main sessions against 164 subagent transcripts; simulations replay recorded sizes and cannot show how behaviour would change.

**Conclusion:** on current defaults no compaction or cache-lifetime setting tested here saves money. What remains is how many subagents run and how much each loads at start (about 50k), which is a workflow choice, not compression.

## M0 exit status

| Item | Status |
|---|---|
| Hook payload shapes, large output | done on Windows |
| FTS5 per OS | partial: macOS, arm64, Node 24 open |
| Hook latency | Windows only |
| Tool-output share on consented sessions | done; target restated |
