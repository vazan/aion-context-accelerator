# Development

## Setup

Node 22.17 or later, pnpm 11.15.1 (see `packageManager`).

```sh
pnpm install --frozen-lockfile
```

## Commands

| Command | Effect |
|---|---|
| `pnpm run typecheck` | type-check `src` and `test`, no output |
| `pnpm test` | compile to `build/`, run `node:test` |
| `pnpm run build` | compile `src` to `dist/` |
| `pnpm run bundle` | build and write the installable plugin to `release/` |
| `pnpm sbom --sbom-format cyclonedx --lockfile-only > sbom.cdx.json` | refresh the SBOM after a dependency change |
| `pnpm run report` | build and run the report |
| `claude plugin validate .` | check the plugin manifest |

Tests create temporary folders and do not use your data directory or transcripts.

## Tests

| File | Covers |
|---|---|
| `test/accelerator.test.ts` | filters, secrets, store, hook and MCP processes, fail-open behavior, import directions |
| `test/gateway.test.ts` | gateway, request rewrite, clearing, summariser, pinning, JSON filter, store limit, wrapper, replay |
| `test/config.test.ts` | settings, wrapping hook, search |
| `test/report.test.ts` | counting, pricing, classification, privacy of output, command line |

## Linux check

```sh
docker build -f test.Dockerfile --build-arg NODE=24 --progress plain .
```

The [CI workflow](../.github/workflows/ci.yml) (Linux, Windows, macOS, x64 and ARM, Node 22 and 24) is started by hand and has never run, because of a GitHub Actions billing limit.

## Conventions

- Strict TypeScript, `erasableSyntaxOnly`, ESM, relative imports with `.ts` extensions (rewritten on build). `accelerator.test.ts` uses `.js` specifiers instead; both resolve.
- No runtime dependencies.
- Modules import only downwards (enforced by a test, see [architecture](architecture.md)).

## Changing behavior

### Add a noise pattern

Add it to `NOISE` in [compress.ts](../src/filters/compress.ts) under its category, with a test showing the lines that must stay. Never drop a line that reports a problem.

### Recognise a new command

Add it to `RULES` in [classify.ts](../src/classify.ts). Order matters: the first match wins. It affects both the plugin and the report.

### Detect a new secret format

Add a pattern to [secrets.ts](../src/policy/secrets.ts) and a case in the tests. Use made-up values only.

### Update prices

Edit `TABLE` and `PRICES_AS_OF` in [pricing.ts](../src/pricing.ts) from the official pricing page. An unknown model is reported as unpriced, not guessed.

### Support another tool

Check the tool's real result shape first: a wrong shape is silently ignored by Claude Code ([findings](07-m0-findings.md), M2). Add the matcher in `hooks/hooks.json` and the branch in [replace.ts](../src/plugin/replace.ts).

## Release

The package is `private`. Publishing, pushing and releasing need the owner's approval. `version` appears in `package.json`, `.claude-plugin/plugin.json` and `src/plugin/mcp.ts`; keep them equal.
