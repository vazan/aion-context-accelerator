# 01. Upstream architecture and license audit (ACA-01)

Audit date: 2026-12-29. Method: GitHub API and public web pages, read only. Nothing was installed, built or executed. Claims below are the projects' own unless marked "verified". No upstream benchmark was reproduced.

## Pinned revisions

| Project | Revision (branch HEAD) | Latest release | License at that revision | Reuse in AION (Apache-2.0) |
|---|---|---|---|---|
| virtual-context/virtual-context | `846c560c6ca34fffa31825b829bb463e09fe1fc5` | v0.8 | AGPL-3.0-or-later (commercial license on request) | **No code.** Ideas only. |
| Open330/context-compress | `59fae35a7b383876a34f84090f6da978e230795a` | v2026.8.3 | MIT | **Held**, see provenance note. |
| mksglu/context-mode | `adf7c3c05771dd3495974d67cac8937b008d6905` | v2.2.25 | Elastic License 2.0 | **No code.** MIT until commit `a48298080e90` (2026-03-03). |
| rtk-ai/rtk (CLI) | `71ee8894753c3069f1d7170af8018e20cae2e998` (`develop`) | v1.4.0 | Apache-2.0 for the root crate | Root `src/` only, with notice. |
| rtk-ai/rtk `engine/`, `proxy/` | same | same | **BUSL-1.1**, Change Date 2030-09-09 | **No code.** The `rtk` binary links `engine`, so do not vendor or redistribute the binary either. |
| microsoft/LLMLingua | `2c6af3f84b9a8f85d6b0903ec13dbed26b7dccf8` | v0.2.2 (2024-04) | MIT (code). Model weights carry their own licenses, not audited. | Optional external service only. |
| bargom/claude-context-saver | `a449a74390d8487c37ae5487661007ac668854fd` | none | MIT | Permitted with notice. |
| vazan/AionNexus (private) | `6bf906c542f93d7cfe7edadee365642aea7e8f93` | none | **No license file** | Reference only until its owner states terms. |

**Provenance note (context-compress).** Its README says it is "Based on context-mode by Mert Koseoğlu — rewritten". Its LICENSE names only Open330. If any code derives from the MIT era of context-mode, that notice is missing; if it derives from a later state, ELv2 applies. Treat as unresolved and copy nothing until it is cleared.

`package.json` in rtk (`openclaw/`) and font licenses in context-mode were not reviewed. Transitive dependencies of the upstreams were not audited because none are adopted.

## Architecture summaries

**virtual-context** (Python HTTP proxy). Stores every turn in SQLite or PostgreSQL; tags topics, summarizes and extracts facts with a model; assembles a bounded window each turn and injects paging tools (`vc_expand_topic`, `vc_find_quote`, `vc_restore_tool`). Defers payload rewrites until the provider cache would have expired. Its published LongMemEval numbers (95/100 against 33/100, fewer tokens) are its own.
Take: verbatim store as source of truth, restorable stubs, deferring rewrites. Leave: model-based summarization in the core, history rewriting by default (see spec §2).

**context-compress** (TypeScript). MCP server with sandboxed execution tools, SQLite FTS5 index, PreToolUse hook that can wrap `Bash` in a filtering CLI. Depends on `better-sqlite3`.
Take (as design): wrap-command route for failing commands.

**Context Mode** (JavaScript, Node ≥ 24.15). Hooks plus MCP; redirects large reads to a sandbox; keeps full output in per-project SQLite FTS5 (stemmed and trigram tables); PostToolUse replaces large output with matching chunks; restores a small state block after compaction. A separate hosted gateway has its own subscription.
Take (as design): per-project store, search-based recovery. Leave: denying tools and naming a replacement call, which injects instructions.

**RTK** (Rust). CLI that rewrites shell commands to filtered equivalents, with per-command filters and a "never worse, never blocks, keeps exit code" rule. `rtk-proxy` (BUSL) compresses `tool_result` blocks in API traffic.
Take: the three filter guarantees as AION invariants. Its own docs note that a cut in command output is much smaller as a cut in cost.

**LLMLingua** (Python). Drops tokens using a small scoring model. Lossy.
Take: optional backend for explicitly unprotected prose. Never for code, errors or structured data.

**Claude Context Saver** (Python engine, function hook). Deterministic filters first, then a `claude -p` summary that spends the user's quota; keeps originals on disk; skips anything that looks like a secret or an exact source read. Its README lists macOS or Linux.
Take: skip rules, savings ledger that counts only applied results.

## Vachi, public pages only

Sources: [pricing](https://vachiai.com/pricing), [context lifecycle](https://vachiai.com/context-lifecycle), [home](https://vachiai.com/).

- Described as an LLM gateway: context paging, smart caching, model routing ("coming soon"). Installed with `npx vachi-claude`.
- Claims "2X usage"; free tier with a "$25 cap for 5h sessions"; paid tiers from $39.99/month. Savings figures are footnoted "based on API pricing".
- Says quality is unchanged on several benchmarks but publishes no scores or method on those pages.
- Not stated: paging trigger or granularity, recovery mechanism, extended cache window conditions, telemetry, supported OS.

**There is no public basis for measuring equivalence.** AION makes no Vachi comparison unless both are run under the protocol in [05](05-benchmark-protocol.md).

## Platform facts that constrain the design (verified in official docs)

| # | Fact | Source |
|---|---|---|
| F1 | Changing `system`, `tools` or an earlier message invalidates later thinking blocks. Claude Opus 5.6, Sonnet 5.6 and Fable 5.2 return 400; Fable 5.1, Opus 5.5, Sonnet 5.5 and Haiku 5.5 may. | [prefix checks](https://platform.claude.com/docs/en/build-with-claude/preserved-thinking/prefix-checks) |
| F2 | Server-side context editing and compaction do not trip that check. | same, and [context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing) |
| F3 | Gateways must forward `system`, `tools`, earlier `messages`, `cache_control`, `anthropic-*` headers, SSE pings and error bodies unmodified. | [gateway protocol](https://code.claude.com/docs/en/llm-gateway-protocol) |
| F4 | Cache read costs 0.05× base input on Opus 5.6 and Sonnet 5.6 (0.025× on Fable 5.2, 0.1× on older models). Writes cost 1.25× (5 min) or 2× (1 h). Lookback is 20 blocks. | [prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) |
| F5 | `PostToolUse.updatedToolOutput` replaces a successful result and must match the tool's output shape, else the original may be used. `PostToolUseFailure` **cannot** replace output. | [hooks](https://code.claude.com/docs/en/hooks) |
| F6 | `PreToolUse.updatedInput` replaces the whole input; permission rules are evaluated on the new input. | same |
| F7 | With only `ANTHROPIC_BASE_URL` set, the claude.ai login stays active and requests carry it through the gateway. | [gateway connect](https://code.claude.com/docs/en/llm-gateway-connect) |
| F8 | Anthropic does not permit third-party developers to route requests through Free, Pro or Max credentials on behalf of users, or to collect or intermediate them. | [legal and compliance](https://code.claude.com/docs/en/legal-and-compliance) |
| F9 | A custom base URL changes client behavior: Remote Control is off, fine-grained tool streaming and model discovery are off by default, and the session is not HIPAA-eligible. | gateway docs |

F7 and F8 together are a legal question for the operator (decision D2 in [04](04-plan.md)): a user running local software on their own machine with their own login is not obviously the case F8 describes, and not obviously outside it.
