# 03. Threat model and security architecture (ACA-12)

> Design target. Partly built: see [traceability](state/TRACEABILITY.md) for what exists and what does not.

## Assets

Provider credentials; source code and tool output in the store; conversation traffic; integrity of what the model reads; user's Claude Code settings.

## Trust boundaries

1. Tool output (repository files, web pages, command output, MCP results) → AION. **Untrusted.**
2. Model → MCP tool arguments. **Untrusted.**
3. Project configuration in a cloned repository → AION. **Untrusted.**
4. Other local processes and web pages → loopback gateway. **Untrusted.**
5. AION → provider or backend. Only allowlisted origins.

Out of scope: an attacker who already runs code as the same user or as an administrator. Encryption at rest does not stop that attacker and is not claimed; rely on OS disk encryption.

## Threats

| ID | Threat | Control | Test |
|---|---|---|---|
| T1 | Credential written to log, DB, crash report or evidence | Headers never serialized; redaction at the log sink; no body logging | Canary key through every path, then scan all files |
| T2 | Secret in tool output retained on disk | Detector → pass through, not stored; `aion purge` | Canary secrets of several formats. Detector misses are expected: residual risk |
| T3 | Local web page or process uses the gateway | Loopback bind, per-install secret, `Host`/`Origin` checks, no CORS | Rebinding and cross-origin requests rejected |
| T4 | Upstream redirected to an attacker | Upstream only from user config; no redirects; TLS verified | Project config tries to set upstream; redirect response |
| T5 | Cross-project or cross-session read through `aion_recall` | Scope from server context; keyed handles; parameterized SQL | Handle from project A requested in B; forged handle |
| T6 | Injection in tool output forges an AION marker or handle, or gets a failure hidden | Markers in input are escaped; handles resolve only in scope; error lines kept verbatim; marker carries no instruction | Fixtures containing fake markers and "ignore previous" text |
| T7 | Compression removes the line that mattered | Invariants §7, stored original, recall, benchmark veto | Seeded-failure corpus |
| T8 | Command wrapper bypasses permission rules or changes meaning | Off by default; never auto-allows; no wrap on unparsed syntax | Denied command stays denied; quoting and chaining fuzz |
| T9 | Filter exhausts CPU or memory (huge or adversarial input) | Size cap, linear-time patterns, hook timeout, fail open | 100 MB line, nested JSON, regex bombs |
| T10 | Store grows or keeps data too long | Default retention 7 days and a size cap; `purge`; `secure_delete`, then vacuum | Expired rows unrecoverable through the API |
| T11 | Ledger tampering or loss changes history | Append-only triggers; integrity check; refuse rather than diverge | Truncated and edited DB |
| T12 | Supply chain | Few dependencies, committed lockfile, `--frozen-lockfile`, no install scripts, SBOM, provenance on publish | CI audit; lifecycle-script check |
| T13 | Install or uninstall damages user settings | Plugin mechanism; any settings edit is shown, backed up and reversible | Uninstall leaves settings byte-identical |
| T14 | Usage or billing misreported | Never modify responses or `usage` | Byte comparison of responses |

## Egress

Default: the configured provider origin, only in gateway mode. Hooks-only mode makes no network calls. No update check, telemetry or crash upload. Each extra destination is an explicit user-config entry. Verified by running the suite with networking denied except the fake upstream.

## Audit trail

Records config changes, purges, recalls, egress destinations and mode switches: time, action, object id, never content. It is local and tamper-evident by hash chain, not tamper-proof against the owner.

## Residual risks

Secret detection is incomplete. Originals on disk are readable by anything running as the user. Compression can hide context no detector classifies as important. Legal status of subscription pass-through is open (D2). Hook and gateway behavior depends on a fast-moving client.
