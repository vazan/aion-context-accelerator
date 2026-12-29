# 02. Technical specification

> Design target. Partly built: see [traceability](state/TRACEABILITY.md) for what exists and what does not.

Status: draft 0.1, specification mode. No implementation exists. F1–F9 refer to [01](01-upstream-audit.md).

## 1. Goal and non-goals

Reduce the input tokens and resource cost of long agent sessions, locally, with recoverable originals and no loss of task correctness. No account, subscription, savings cap or remote telemetry.

Non-goals for 1.0: model routing or model substitution, hosted service, bypassing limits, altering usage reporting, model calls on the default path.

**50% net savings is a research target, not a promise.** An upper bound is roughly `share of cost from compressible tool output × compression ratio`. Output tokens, system prompt, tool definitions and user text are untouched. M0 measured it on the operator's sessions: the ceiling is about 6% of API-equivalent cost and a realistic figure about 4% ([07](07-m0-findings.md)). The working target for L1 is 3–6%.

## 2. The central design rule

**Transform content once, before the model first sees it, and never change it again.**

Vachi-style paging of old history means editing earlier messages. On current models that breaks preserved thinking (F1), contradicts gateway requirements (F3) and usually costs more in cache rewrites than it saves (§8). Therefore:

| Lever | Default | How |
|---|---|---|
| L1 Ingest-time compression of new tool output | on | Hooks (§6) |
| L2 Recovery of originals on demand | on | MCP tools |
| L3 Cache-friendliness checks and reporting | on | Policy engine, observe only |
| L4 Gateway ingest-time compression | off, opt-in | Frozen substitution ledger (§5.3) |
| L5 Eviction of old content | off, opt-in | Server-side context editing (F2) if the user enables it |
| L6 Lossy model compression | off, opt-in | External backend, unprotected prose only |

"Virtual paging" in AION means: the full original lives in the local store, the context holds a smaller representation with a handle, and the model can page the detail back in. It does not mean removing earlier turns behind the client's back.

## 3. Packages

pnpm workspace, TypeScript strict, ESM, Node ≥ 24 LTS.

| Package | Responsibility | May depend on |
|---|---|---|
| `@aion/protocol` | Types and validators for Messages requests, SSE framing, hook payloads, tool output shapes | — |
| `@aion/storage` | SQLite, content addressing, retention, migrations | protocol |
| `@aion/filters` | Pure deterministic compressors | protocol |
| `@aion/context` | Page model, state machine, dependency graph | protocol, storage |
| `@aion/policy` | Protection, secrets, egress, cache economics | protocol, context |
| `@aion/gateway` | Loopback pass-through proxy | context, filters, policy |
| `@aion/claude-plugin` | Hooks, MCP server, manifest | context, filters, policy |
| `@aion/evaluation` | Harness, metrics, evidence | protocol |
| `@aion/cli` | `aion` command: init, doctor, stats, recall, purge, gateway, uninstall | all above |

Dependency direction is enforced in CI. `filters` and `policy` do no I/O.

## 4. Data model

One database per user, rows scoped by project. WAL mode, `busy_timeout`, `foreign_keys=ON`.

```
blob(id TEXT PK, bytes BLOB, size INT, created_at)          -- id = HMAC-SHA256(install_key, bytes)
project(id TEXT PK, root_path TEXT)                         -- id = hash of canonical real path
observation(id, project_id, session_id, tool_use_id, tool_name,
            input_digest, blob_id, exit_code, created_at, expires_at)
representation(observation_id, filter_id, filter_version, blob_id, tokens_est, applied BOOL)
dependency(from_obs, to_obs, kind)                          -- reads | edits | supersedes | derived_from
page(observation_id, state, pinned BOOL, state_changed_at)
ledger(session_id, content_hash, output_blob_id, decided_at) -- gateway only, append-only
audit(seq, at, actor, action, object_id, detail_json)        -- append-only, no content
```

Handles are keyed HMACs, so a handle cannot be derived from guessed content. Handles are an address, not a permission: every read also checks project scope.

### Page states

`RESIDENT` (original in context) · `COMPRESSED` (smaller representation in context) · `PAGED_OUT` (stub only, L5) · `RECALLED` (a range was returned as a new result) · `EXPIRED` (purged by retention). `PINNED` and `PROTECTED` are flags that forbid leaving `RESIDENT`.

Allowed: new → RESIDENT or COMPRESSED; RESIDENT → PAGED_OUT (L5 only); COMPRESSED/PAGED_OUT → RECALLED; any unpinned → EXPIRED. COMPRESSED never becomes a different COMPRESSED.

### Protected observations (never transformed)

System prompt and tool definitions; user messages; assistant text, `thinking`, `redacted_thinking`, `tool_use`; file reads used for editing (`Read` and notebook reads); edit and write results; image and document blocks; MCP results not on an allowlist; anything matching the secret detector (passed through, **not stored**); anything a user rule names; any result below the size floor.

### Dependencies

Path-based edges (`Read` → later `Edit`; newer read supersedes older). Used by L5 to refuse eviction of anything an open edit depends on, and by stats. They never justify deleting an original.

## 5. Gateway (ACA-03)

### 5.1 Pass-through (default)

- Binds `127.0.0.1` / `::1` only; non-loopback needs an explicit flag and a token. Requires a per-install path or header secret, and rejects unexpected `Host` headers (DNS rebinding).
- `POST /v1/messages` (any query), `POST /v1/messages/count_tokens`, `HEAD /api/hello`. Other paths: 404.
- Uses `node:http`/`https`, not `fetch`, so bytes and encodings are not rewritten.
- Forwards request bytes unchanged. Parsing is on a copy.
- Streams without buffering; keeps `ping` events and event order; applies backpressure.
- Client disconnect aborts the upstream request.
- Upstream status, body, `retry-after`, `x-should-retry`, `anthropic-ratelimit-unified-*` pass through unchanged.
- One configured upstream origin. No redirects followed. TLS verification cannot be disabled.
- Credentials are forwarded in memory, never logged or written.

Only Anthropic Messages in 1.0. OpenAI-compatible and cloud formats are later work.

### 5.2 Credential modes

`api-key` (default for gateway use): the client's key is forwarded. `subscription`: blocked unless decision D2 approves it; then it requires `aion gateway --allow-subscription-passthrough`, forwards `Authorization` and `anthropic-beta` verbatim, and stores neither.

### 5.3 Transform mode (L4)

1. Only `tool_result` blocks in the **final** user message are candidates.
2. For each, the decision and exact output bytes are committed to `ledger` **before** the request is sent.
3. On later requests, a block whose `(session, content_hash)` is in the ledger is replaced by the stored bytes. A block not in the ledger and not in the final message is left alone.
4. Nothing else in the body changes. `tool_use_id`, `is_error`, block order and `cache_control` are preserved.
5. If the ledger cannot be written, forward the original. If the ledger is unreadable for a session that has entries, refuse the request with a clear error instead of sending a different history.
6. An upstream 400 about thinking binding is returned unmodified; the session is switched to pass-through and reported.

Known consequence: turning transform mode off, or losing the ledger, mid-session changes history and invalidates thinking. Claude Code removes earlier thinking and retries, which costs quality and cache. Rollback guidance is in [06](06-operations.md). Because F3 says to forward earlier messages unchanged, L4 ships only if M5 tests with `prefix_mismatch_behavior: "error"` pass, and it stays labelled experimental.

## 6. Claude Code integration (ACA-08)

A plugin (name must not start with `claude-` or `anthropic-`; proposed `aion-context`). All hooks use exec form: `"command": "node"`, script path in `args`.

| Hook | Matcher | Action |
|---|---|---|
| `PostToolUse` | `Bash`, `PowerShell`, `Grep`, `Glob`, allowlisted `mcp__*` | Store original, return `updatedToolOutput` in the tool's own shape |
| `PostToolUseFailure` | — | Record only. Output cannot be replaced (F5) |
| `PreToolUse` (opt-in) | `Bash`, `PowerShell` | Wrap known commands as `aion run -- …` so failing output is filtered too |
| `SessionStart`, `SessionEnd` | — | Session record, retention sweep |

MCP server (stdio): `aion_recall(handle, lines?, grep?)`, `aion_search(query)`, `aion_stats()`. Results are size-capped and paginated; project scope comes from the server's own working directory, not from arguments.

`aion run` wrapping rules: preserve exit code, signals, stdin and interactive behavior (no wrap when a TTY or background run is needed); never wrap compound commands it cannot parse; never return `permissionDecision: "allow"`, use `ask` or leave the normal flow. It changes what permission rules see (F6), and in auto mode `updatedInput` without a decision can cause a denial, so it is **off by default** and tested against both before it can be recommended.

Every hook fails open: on any error, timeout or unknown shape, the original result stands and a local diagnostic is written. The marker added to compressed output is fixed, factual text, documented in full:

```
[aion: 412 of 2,108 lines shown; original: aion:7f3c… ]
```

M0 results ([07](07-m0-findings.md)): above 30,000 characters the hook gets a truncated `stdout` plus `persistedOutputPath`; filters read that file, and the replacement must fit Claude Code's preview of about 2 KB. The transcript records the replaced output, so the store is the only copy of small originals.

## 7. Compression (ACA-04)

Contract: `filter(input, ctx) → {output, kept_ranges, dropped_summary} | null`.

Invariants, checked in the wrapper for every filter:
1. Deterministic: same bytes and version give same bytes. No clock, locale or randomness.
2. Never larger. Require ≥ 20% and ≥ 500 estimated tokens saved, else return the original.
3. Every line classed as error, warning, failure, stack frame or summary by the filter's detector appears verbatim.
4. Kept lines are verbatim substrings in original order, with original line numbers or file:line references.
5. Every omission is marked with a count.
6. Original is durably stored first. No storage, no compression.
7. Unrecognized format returns null. No generic truncation.

| Filter | Input | Keeps | Drops |
|---|---|---|---|
| git | status, log, diff stat, push/fetch | changed paths, hunks, conflicts, refs, hashes | progress, hints |
| npm/pnpm | install, run | errors, warnings (grouped with counts), audit summary, final state | fetch and progress lines |
| test | vitest, jest, pytest, `go test`, cargo | every failure with assertion, diff and stack; counts | passing case lines |
| compiler | tsc, eslint, gcc/clang, rustc, MSBuild | every diagnostic with location; identical ones grouped with all locations | progress, timing |
| json | large arrays and objects | schema, counts, first and last items, items with error-like fields, JSON paths | repeated items. Output is a labelled view, never presented as the original JSON |
| search | grep, rg, glob | every file with match count, first N matches per file | further matches, listed by line number |

`git diff` hunks used to edit code are not dropped. PowerShell output is normalized for detection only; kept bytes stay original.

## 8. Cache-aware policy (ACA-06)

L1 costs nothing in cache: content is transformed before first write.

For any change to already-cached history (L5): let `r` be tokens removed, `S` retained tokens after the first changed position, `w` and `q` the write and read multipliers, `N` expected further requests.

```
net saving = q·r·N − (w − q)·S      (in base input tokens)
break-even N* = (w − q)·S / (q·r)
```

| Model class | w | q | N* |
|---|---|---|---|
| Opus 5.6, Sonnet 5.6, 5 min | 1.25 | 0.05 | 24·S/r |
| same, 1 h | 2 | 0.05 | 39·S/r |
| Fable 5.2, 5 min | 1.25 | 0.025 | 49·S/r |
| older 0.1× models, 5 min | 1.25 | 0.10 | 11.5·S/r |

So with a warm cache, removing 20k tokens ahead of 80k retained needs about 96 further requests to pay off on Opus 5.6. Rules: never evict while the cache is presumed warm unless the context limit forces it; after TTL expiry the rewrite is already due, so only the thinking cost remains; count dropped thinking as a cost; prices and multipliers live in a versioned table, and an unknown model means no eviction.

Observed `cache_read_input_tokens` and `cache_creation_input_tokens` (gateway only) replace the presumption. Hooks-only mode has no usage counts in hook payloads; `aion stats` may read them from the session transcript (`transcript_path`), which is an undocumented format.

AION does not add `cache_control`, change TTLs, send keep-alive or pre-warm requests.

## 9. Optional compression backend (L6)

Interface: `compress(text, budget) → text`, over an operator-configured endpoint (vLLM OpenAI-compatible on DGX Spark, ARM64, or LLMLingua as a separate service). Off by default; endpoint must be in the egress allowlist; timeout falls back to deterministic output; input limited to unprotected prose; never code, diffs, errors or JSON; model and license recorded per run. vLLM settings are not specified until measured on the target hardware.

## 10. Platform compatibility

Required on Linux, Windows and macOS.

| Target | Tier | CI |
|---|---|---|
| Linux x64 (glibc) | 1 | native runner |
| Linux arm64 (glibc, incl. DGX Spark) | 1 | native ARM runner or the Spark |
| Windows x64 | 1 | native runner |
| Windows arm64 | 2 | native ARM runner |
| macOS arm64 | 1 | native runner |
| macOS x64 | 2 | native runner while offered |
| Linux musl, WSL | 2 | container; WSL manual |

Tier 1 blocks a release. A platform is "supported" only with a recorded green run on it.

Design choices: `node:sqlite` (no native addon to compile; FTS5 trigram verified on Node 22 on Windows x64, Ubuntu x64 and Alpine x64; search text is always quoted); `node` exec-form hooks, no shell scripts; loopback TCP, no Unix sockets or named pipes.

| Difference | Rule |
|---|---|
| Paths | `node:path` and `realpath`; accept `\` and `/`; case-fold project identity on Windows and default macOS volumes; handle spaces, non-ASCII, long paths, UNC |
| Data directory | Linux `$XDG_DATA_HOME/aion`, macOS `~/Library/Application Support/aion`, Windows `%LOCALAPPDATA%\aion` |
| Permissions | POSIX 0700/0600; Windows relies on the profile ACL and `doctor` checks that no broad group has access |
| Line endings, encodings | Keep original bytes; detect CRLF, BOM, UTF-16 and console code pages; if unsure, do not transform |
| Shells | Bash tool may run Git Bash on Windows; `PowerShell` is a separate tool with its own matcher and fixtures |
| Process control | Signals on POSIX; process-tree termination on Windows |
| Network drives | SQLite WAL is unsafe there; `doctor` refuses the location |

## 11. Configuration and observability

`aion.config.json`, user level then project level. A project file may only tighten: it cannot change upstream, egress, credential mode, retention upward or secret rules. Local logs hold sizes, ids, decisions and durations, never content. `aion stats` reports estimated tokens (labelled as estimates) and, in gateway mode, provider-reported usage.
