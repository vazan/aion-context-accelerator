# Architecture

One TypeScript package, ESM, no runtime dependencies. It has two independent parts that share only `classify.ts`.

## Modules

| Path | Responsibility |
|---|---|
| `src/plugin/hook.ts` | hook process: read payload, fail open |
| `src/plugin/replace.ts` | decide whether to replace a result, and build the replacement |
| `src/plugin/mcp.ts` | MCP server: recall and stats |
| `src/context/shrink.ts` | check, compress, store, mark: shared by hook, wrapper and gateway |
| `src/gateway/` | loopback proxy and request rewrite |
| `src/replay.ts` | offline benchmark over transcripts |
| `src/filters/compress.ts` | deterministic compression and its guarantees |
| `src/policy/secrets.ts` | secret detector |
| `src/storage/store.ts` | SQLite store, handles, project identity, retention |
| `src/aion.ts` | `aion` command |
| `src/classify.ts` | command to category, shared by plugin and report |
| `src/transcripts.ts` | read transcripts into numbers |
| `src/analyze.ts` | aggregate |
| `src/pricing.ts` | price table, model family names |
| `src/render.ts` | text output |
| `src/cli.ts` | `aion-report` command |

A test enforces the import directions (`context` uses `filters`, `policy`, `storage`; `gateway` and `plugin` use `context` and below) and that only `gateway` can open a connection.

## Plugin data flow

```mermaid
flowchart TD
  T[Bash, PowerShell or Grep result] --> H[hook]
  H --> R{supported, one plain command,<br/>no secret?}
  R -- no --> U[original stays]
  R -- yes --> C{compress:<br/>at least 20% smaller?}
  C -- no --> U
  C -- yes --> S[(store original)]
  S -- fails --> U
  S -- ok --> M[model receives marker + short text]
  M -. aion_recall handle .-> V[MCP server] --> S
```

## Design rules

1. **Compress once, before the model first sees the output.** Earlier messages are never edited, so prompt caching and preserved thinking are not disturbed.
2. **Store first.** If the original cannot be saved, nothing is replaced. Claude Code's transcript records the replaced text, so for these outputs the store is the only copy of the original ([findings](07-m0-findings.md), M6).
3. **Fail open.** An error never blocks a tool call or alters its output.
4. **When unsure, do nothing.** Unrecognised commands, shapes and formats pass through.
5. **Keep it deterministic.** The same input gives the same text.
6. **No network except the gateway,** which talks to one fixed upstream.

## Report data flow

`findTranscripts` → `load` (streams each `.jsonl`, deduplicates ids) → `analyze` → `render` or JSON. Content is read to measure and classify it; only numbers and fixed names are kept in the report.

## Decisions

The scope was cut from a full accelerator (gateway, paging, packages) after measurement showed a small ceiling for tool-output compression. See [plan](04-plan.md) (D6) and [findings](07-m0-findings.md). Implementation then resumed for the hook and MCP path only (D7, [state](state/EXECUTION-STATE.json)). What is built and what is missing is tracked in [traceability](state/TRACEABILITY.md).
