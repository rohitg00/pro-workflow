---
name: orchestrate
description: Runs a large feature from one outcome brief through research, implementation and review, and stops only for decisions that change the result. Use when a feature needs several components, an architecture decision or more than one agent.
user-invocable: true
---

# Orchestrate

State the outcome once. Let the work run, and bring the user only the decisions that change the result.

> $orchestrate Add webhook delivery with retries. Existing API clients must keep working.

A useful run ends with one delivered webhook, one retried webhook that arrives once, and the existing client tests still passing.

## Write the brief

A brief states four things. It leaves the order of the steps to the agent that does the work.

| Part | Example |
|---|---|
| Outcome | Customers receive a webhook for each order event. |
| Evidence to use | The failing delivery in the CI logs. The retry code in the payment client. |
| What must stay the same | Existing API responses and their tests. |
| Check | The project's `verify` skill, or the command that drives the running app. |

Ask for the whole outcome. "Fix the root causes of our flaky tests, and use the CI data to find them" gets a better result than a list of commands to run five times.

## Run the work

1. Research the affected path. Give reads and searches to the `scout` agent so that the main session keeps its context.
2. Share a plan when several decisions interact, or when the user asked to approve one. In other cases, continue.
3. Implement toward the outcome. Check the result at each milestone. Change the plan when the code shows a better route.
4. Review the final diff with the `reviewer` agent or the host's code review.
5. Run the check from the brief on the final state. Report what ran and what you observed.

## Decide when to stop for the user

Stop for a decision that changes the result and that the code cannot answer.

- An architecture choice with a lasting cost, such as a new dependency or a schema change.
- Scope that grows past the brief.
- Missing access, credentials or authorization.
- An action that is hard to reverse.

Continue independent work while the answer is pending. Honor explicit review requests and required approvals.

## Agents

| Work | Agent | Reason |
|---|---|---|
| Research | `scout` | Runs in the background and scores readiness. |
| Plan and implement | `orchestrator` | Carries the brief through to the check. |
| Review | `reviewer` | Verifies each finding against the code. |
| Hard failure | `debugger` | Investigates one failure in a systematic way. |

Small fixes, single-file changes and documentation changes do not need this skill.
