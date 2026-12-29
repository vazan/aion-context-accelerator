# A/B benchmark, 2026-12-29

`node scripts/bench.mjs --models haiku,sonnet --reps 5`: Claude Code 2.1.358 on Windows, 100 runs, plugin off and on, every answer checked. Synthetic tasks, one question per session, built to print noisy output.

**Answers: 50/50 correct without the plugin, 50/50 with it.**

Mean per run. Cost is the CLI's API-equivalent figure in USD; input includes cached tokens.

| Task | Plugin acted | Haiku cost off → on | Sonnet cost off → on | Sonnet input tokens off → on |
|---|---|---|---|---|
| passing test suite | yes | 0.00230 → 0.00100 | 0.0433 → 0.0174 | 19,551 → 13,658 |
| build with one warning | yes | 0.00165 → 0.00101 | 0.0313 → 0.0179 | 16,439 → 13,599 |
| search, answer in an omitted match | yes, recalled 5/5 | 0.00198 → 0.00141 | 0.0368 → 0.0231 | 17,963 → 22,438 |
| failing test, command given | no (failed command) | 0.00213 → 0.00214 | 0.0401 → 0.0449 | 18,695 → 19,305 |
| failing test, Claude picks the command | no, 0/10 sessions | 0.00251 → 0.00251 | 0.0371 → 0.0465 | 26,441 → 27,152 |

## Reading it

- Where the filter applies, cost fell by 29 to 60%.
- Where it does not apply, the plugin costs something: about 600 more input tokens per request for the recall tool (tool search was off here).
- A recall adds a turn. In the search task, total input tokens went **up** although cost went down.
- The mixed average (Haiku −24%, Sonnet −21%) reflects the choice of tasks, not real use. On real transcripts the filters remove 0.16% of tool result characters.
- With 5 repetitions, short sessions and a shared prompt cache, treat cost differences under about 20% as noise.

## Not measured

Long sessions, real repositories, task quality beyond a checked fact, Opus, other agents (Codex and Copilot cannot load these hooks).
