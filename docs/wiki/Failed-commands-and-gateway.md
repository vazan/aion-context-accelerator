[Version française](Commandes-en-echec-et-passerelle)

# Failed commands and gateway

Claude Code does not let a plugin replace the output of a failed command. There are three ways around it.

## Automatic wrapping (off by default)

Put `{"wrapFailedCommands": true}` in `aion.config.json` in your [data folder](Privacy-and-data). Single test, build and package commands then have their output shortened even when they fail. Narrow permission rules such as `Bash(npm test:*)` no longer match the rewritten command, so you are asked to approve it.

## `aion run`

```sh
node /path/to/aion-context-accelerator/dist/aion.js run "npm test"
```

The exit code is kept. The command runs in the system shell (`cmd.exe` on Windows) and output appears when it finishes.

## Gateway (API keys only)

Subscription sign-ins are refused. From your project's root:

```sh
node /path/to/aion-context-accelerator/dist/aion.js gateway
```

It prints an `ANTHROPIC_BASE_URL`. Set it for your Claude Code session and load the plugin too, so `aion_recall` works.

- Keep it running for the whole session.
- Do not add it, or run `purge --all`, in the middle of a session.
- The URL holds a secret: do not share it.
- `--pass-through` forwards everything unchanged.

It was tested against a local fake API, not the real one.

### Optional features (off by default)

| Option | Effect |
|---|---|
| `--clear-old-tool-results` | asks the API to clear old tool results (beta). Each clearing writes the prompt cache again, and Claude may need to read something twice. Not tried against the real API |
| `--backend http://host:8000 --backend-model <model> --backend-tools WebFetch` | **lossy**: summarises long prose from the listed tools on your own OpenAI-compatible server. The original can be recalled. Tested with a fake server only |
