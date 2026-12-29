# Security and privacy

This page describes what is implemented. The [threat model](03-threat-model.md) covers the larger design that was not built.

## Data handled

| Data | Plugin | Report |
|---|---|---|
| Tool output | stored locally when shortened, 7 days | read to measure, not kept |
| Prompts, code, commands | command text is inspected to classify it, not stored | read, not printed |
| Network | none | none |

## What protects you

- Output matching the secret detector is passed through unchanged and **not written to disk**.
- Originals are readable only within the project that produced them.
- Handles are keyed, so they cannot be computed from guessed content.
- Queries are parameterised.
- On Linux and macOS, `key` and `store.db` are created with mode 0600 and the folder with 0700 (if the plugin creates it).
- Deletion uses `secure_delete`, followed by a WAL checkpoint and `vacuum`.
- Hook errors report only the error name, never the payload.

## Known gaps

- **The store is not encrypted.** Anything running as your user can read it. On Windows it relies on your profile's permissions.
- **Secret detection is incomplete.** It recognises private key blocks, AWS access key ids, GitHub, Slack, Google and `sk-` keys, JWTs, credentials in URLs, `Authorization` headers and common `password=` / `token:` / `*_SECRET=` forms. Observed **not** detected, among others:

  | Example form |
  |---|
  | `DB_PASS=…` |
  | `aws_secret_access_key = …` |
  | `glpat-…` (GitLab) |
  | `sk_live_…` (Stripe) |

  Output like this can be stored in clear text for 7 days.
- Expired originals are unreadable through AION at once but stay on disk until the next purge (session start or `aion purge`).
- `purge --all` keeps the `key` file.
- Command output is untrusted text. It can contain a fake `[aion: …]` line; a forged handle only resolves to output already stored for the same project.
- Compression can remove context that no pattern marks as important; see [known limits](reference.md#known-limits-of-the-rules).
- Recalled text is returned to the model as is, including any instructions embedded in it.

## If a secret was stored

```sh
node dist/aion.js purge --all
```

This deletes all originals and cannot be undone. Rotate the secret as well: the command output was also visible to the model.
