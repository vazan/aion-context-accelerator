[Version française](Rapport-d-utilisation)

# Usage report

```sh
node dist/cli.js --since 14
```

Reads your local Claude Code transcripts, changes nothing, sends nothing, and prints only numbers and category names.

| Option | Effect |
|---|---|
| `--since N` | last N days |
| `--exclude text` | skip project folders containing this text; may repeat |
| `--dir path` | another transcript folder |
| `--json` | machine-readable |

## Reading it

- **Cost** is an estimate at API list prices, not what a subscription charges.
- **Context per request** is all input tokens, cached or not.
- **Long context written to cache again** means the cached copy expired or was lost.
- **Tool results** are counted in characters.
