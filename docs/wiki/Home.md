[Version française](Accueil)

# AION Context Accelerator

Local tools for Claude Code. No telemetry, no runtime dependencies. Version 0.5.0.

| Tool | What it does | Page |
|---|---|---|
| Plugin `aion-context` | shortens noisy command output before Claude reads it; the original stays recoverable for 7 days | [Using the plugin](Using-the-plugin) |
| `aion run` and `aion gateway` | also cover failed commands | [Failed commands and gateway](Failed-commands-and-gateway) |
| `aion-report` | shows where your tokens and API-equivalent cost go | [Usage report](Usage-report) |

**Expect very little saving.** Replayed over the author's own transcripts, the filters would have removed 0.16% of tool result characters, mostly because chained commands and file reads are left alone. Measure yours with `node dist/aion.js replay`.

Start with [Install](Install). Full reference and developer pages are in the repository's `docs/` folder.
