[Version française](Confidentialite-et-donnees)

# Privacy and data

- No telemetry. Only the optional gateway uses the network: to api.anthropic.com and, if you set `--backend`, to your summariser server (use HTTPS beyond your own machine).
- Shortened originals are stored locally, **unencrypted**, for 7 days, or until you unpin them if pinned. Above 200 MB the oldest unpinned ones are dropped.
- Output that looks like a secret is not shortened or stored. **Detection is incomplete.**

| System | Data folder |
|---|---|
| Windows | `%LOCALAPPDATA%\aion` |
| macOS | `~/Library/Application Support/aion` |
| Linux | `~/.local/share/aion` (or `$XDG_DATA_HOME/aion`) |

Set `AION_DATA_DIR` to use another folder.

## If a secret was stored

```sh
node dist/aion.js purge --all
```

This cannot be undone. Also change the secret: Claude saw the output.
