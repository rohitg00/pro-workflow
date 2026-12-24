---
name: skill-router
description: Recommends one Pro Workflow skill or command for a job and explains when to use it. Use when asked which workflow fits, what is available or how to choose between similar skills.
user-invocable: true
---

# Choose a workflow

Read the user's goal and requested output. Pick the smallest matching tool. Return its name, why it fits, the first step and how to recognize success. If no skill helps, answer directly. A routing question alone does not authorize execution.

## Common choices

| Request | Start here | Evidence of success |
|---|---|---|
| Where does the payment retry happen? | `module-map` | Trace one call from entry to the retry decision, with file paths. |
| Fix a duplicate retry and prove it | `pro-workflow` | A retry produces one delivery. Two independent requests produce two. |
| Put that failure into an issue draft | `bug-capture` | A reproducible draft distinguishes reported and observed results. |
| Did we decide this before? | `replay-learnings` for a correction, `wiki-query` for a recorded decision | Return a relevant rule or cited passage. Distinguish an empty search from a failed one. |
| Which checks ran before we stopped? | `session-handoff` | Check the checkout against the prior note and identify stale evidence. |
| Run the project checks before stopping | `wrap-up` | Each applicable check has an observed result or a reason it could not run. |
| Keep CI time and flaky tests under control each week | `scheduled-maintenance` | Each task has a measured target, a check and a schedule. |
| The agent makes choices our team would not make | `principles-docs` | A short document states the decision and its reason. `CLAUDE.md` points to it. |
| Is my plugin working? | `/pro-workflow:doctor` | An isolated check distinguishes local failures from live integration issues. |

Check which skills and commands are active before recommending them. Without a matching skill, describe the next manual step. A portable install does not provide plugin hooks, SQLite or provider tools.

The labels below describe intended use. `[human]` means a deliberate request, and `[auto]` means a matching task can trigger the skill. Neither grants write or publishing permissions.

## Self-correction and memory

- `learn-rule` `[human]` - propose a scoped rule and confirm where it was saved.
- `replay-learnings` `[auto]` - surface past learnings relevant to the task before you start.
- `insights` `[human]` - correction trends, heatmaps, productivity view.
- `skill-optimizer` `[human]` - train a skill's SKILL.md against accumulated corrections.

## Planning and decisions

- `plan-interrogate` `[human]` - resolve open design decisions and record the reasoning.
- `domain-modeling` `[human]` - build the project's shared vocabulary and bounded contexts up front.
- `principles-docs` `[human]` - write product principles, design principles and a threat model for agents to follow.
- `improve-architecture` `[human]` - review an area and recommend the smallest structural change.
- `thoroughness-scoring` `[auto]` - score each decision point 1-10 so effort tracks stakes.
- `orchestrate` `[human]` - run a large feature from one outcome brief and stop only for real decisions.

## Multi-agent and parallel work

- `agent-teams` `[human]` - lead plus teammates sharing one task list.
- `batch-orchestration` `[human]` - split a large change into independent units, one agent each.
- `parallel-worktrees` `[human]` - isolate concurrent local edits in separate checkouts.
- `sprint-status` `[human]` - status across active parallel sessions.

## Context and tokens

- `context-engineering` `[human]` - choose what to retain, compress or isolate.
- `context-optimizer` `[human]` - trim token usage when a session drags.
- `compact-guard` `[human]` - preserve critical state before compaction.
- `token-efficiency` `[auto]` - anti-sycophancy, one-pass output, stop on evidence.
- `mcp-audit` `[human]` - find the missing tool context, then check duplicates, trust and measured cost.

## Quality and review

- `tdd` `[human]` - start with a failing test, then implement and simplify.
- `deslop` `[auto]` - simplify a branch diff or review a skill file.
- `smart-commit` `[human]` - quality gates, staged review, conventional commit.
- `llm-gate` `[auto]` - LLM-verified checks on commits, patterns, patches.
- `llm-council` `[human]` - multi-LLM deliberation on a hard call.
- `safe-mode` `[human]` - hook-enforced guard against destructive operations.

## Design and writing

- `design-engineering` `[auto]` - interface craft: motion decision framework, easing, timing, springs, component feel, visual foundations.
- `writing-guidelines` `[auto]` - clear-writing standards for docs, UI copy, error messages, commit and PR text.

## Knowledge and research

- `wiki-builder` `[human]` - start and grow a persistent FTS5-indexed wiki.
- `wiki-query` `[auto]` - BM25 retrieval over a wiki with citations.
- `wiki-research-loop` `[human]` - budget-capped auto-grow of a wiki.
- `wiki-viewer` `[human]` - self-contained HTML view of a wiki.
- `survey-generator` `[human]` - structured literature survey on a topic.

## Orientation, cost, lifecycle, setup

- `module-map` `[auto]` - one-screen map of an unfamiliar area.
- `bug-capture` `[auto]` - prepare a reproducible issue draft and file only on request.
- `cost-tracker` `[human]` - session cost and budget alerts.
- `permission-tuner` `[human]` - generate allow/deny rules from denial patterns.
- `wrap-up` `[human]` - end-of-session ritual: audit, persist learnings, handoff.
- `session-handoff` `[human]` - prepare a resume note and check for changes to the checkout on return.
- `file-watcher` `[human]` - hooks that react to config/env/dep changes.
- `auto-setup` `[human]` - configure gates, hooks, settings for a new project.
- `scheduled-maintenance` `[human]` - choose recurring maintenance and write each task as an outcome prompt.
- `pro-workflow` `[auto]` - trace a real case, implement the agreed change and verify a nearby case.
- `skill-router` `[human]` - choose a workflow and an observable result.

## Plugin commands

In Claude Code, use the prefix `/pro-workflow:` with a command name. Some commands share a skill name. Others cover several operations.

| Job | Command names |
|---|---|
| Setup and diagnostics | `auto-setup`, `doctor`, `mcp-audit`, `permission-tuner`, `safe-mode` |
| Plan and deliver | `develop`, `parallel`, `sprint-status`, `deslop`, `commit` |
| Rules and notes | `learn`, `learn-rule`, `list`, `search`, `replay`, `wiki` |
| Context and feedback | `compact-guard`, `context-optimizer`, `cost-tracker`, `insights`, `skill-optimize` |
| End or resume a session | `wrap-up`, `handoff` |
