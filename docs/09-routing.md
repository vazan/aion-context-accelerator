# Subagent model routing: measurement, 2026-12-29

## Why

On the operator's last 14 days, subagents were 81% of API-equivalent cost, and the custom agents in use inherit the main session's model.

## What the rules would have cost

`aion route` reprices the recorded tokens. It assumes the cheaper model would have used the same tokens.

| Rules | Estimated saving, 14 days |
|---|---|
| `{"*": "sonnet"}` | 19.2% |
| the same, plus search and research agent types on `haiku` | 19.4% |
| read-only types (reviewers and auditors included) on `haiku`, other Opus subagents on `sonnet` | 28.9% |

## Quality check

`node scripts/bench-route.mjs`: Claude Code 2.1.358, Sonnet as main model, one subagent per run on the routed model. The routed model was confirmed in every run of the harder set.

| Task, scored automatically | Haiku | Sonnet | Opus |
|---|---|---|---|
| find a race condition across five files | 5/5, $0.027 | 5/5, $0.054 | 5/5, $0.071 |
| report three planted flaws, no false positive | 5/5, $0.030 | 5/5, $0.041 | 5/5, $0.069 |
| write an expression evaluator judged by hidden tests | 5/5, $0.040 | 5/5, $0.074 | 5/5, $0.118 |

Cost is per run and includes the Sonnet session that delegates. An earlier set of three easier tasks was run once each on Haiku and Opus: all passed.

## What this does not show

The tasks are small, self-contained and take under a minute. **No model failed any of them, so the test cannot tell the models apart.** It does not show that a cheaper model is as good on long implementation work, large repositories or real reviews, where more turns or a missed problem can cost more than the price difference.
