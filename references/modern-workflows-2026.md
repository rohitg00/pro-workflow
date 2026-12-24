# Modern Workflows

The power-user loop shifted from single-session prompting to orchestrating many agents and routing work by role. More of that work now runs away from the terminal: in cloud sessions, in Projects and on a schedule. These patterns layer on top of the eight core pro-workflow patterns.

The Claude Code facts on this page were checked against code.claude.com/docs on 2026-12-24. Other agents differ.

## Where work runs

| Surface | Use it for | Start it |
|---|---|---|
| Project | A large task, or a stream of related tasks. Claude runs them as parallel cloud threads and reports when it needs input. | Desktop app Code tab, or claude.ai/code |
| Cloud session | One task that does not need your machine. | `claude --cloud "<task>"`, the web or the mobile app |
| Scheduled task | Recurring maintenance with a clear outcome. | `/schedule` |
| Claude Tag | Work that a team hands to Claude from a Slack channel. Team and Enterprise plans. | `@Claude` in a channel, after an admin pairs the workspace |
| Local session | Work that needs a local database, an emulator, a VPN or your own files. | `claude`, or `claude --worktree` for an isolated checkout |

Handoff from a terminal goes one way. `claude --cloud` starts a new cloud session, and `--teleport` pulls a cloud session into the terminal. A Project thread can also run on your computer through `claude remote-control`.

## What follows the work

A cloud session starts from a fresh clone. Configuration that exists only on your machine does not reach it.

| Piece | Local session | Cloud session on one repository | Project cloud thread |
|---|---|---|---|
| `CLAUDE.md` and `.claude/rules/` in the repository | Yes | Yes | Yes |
| Skills, agents and commands in `.claude/` | Yes | Yes | Yes, with exceptions |
| Hooks in `.claude/settings.json` | Yes | Yes | No |
| `.mcp.json` servers | Yes, after approval | Yes | No. Use claude.ai connectors |
| Plugins from your user settings | Yes | No. Enable the plugin for your claude.ai account | No. Enable it at claude.ai/customize/plugins |
| Files in your home directory | Yes | No | No |

This has two effects on pro-workflow:

- Saved rules live in a local database at `~/.pro-workflow/data.db`. A cloud session does not have that file. Put a rule that must follow the work into `CLAUDE.md` or `.claude/rules/`.
- Rule capture and the Git guards run where hooks run. A Project thread that runs on your computer through Remote Control uses your local hooks.

## Outcome prompts

State the outcome, the evidence and the check. Leave the order of the steps to the model.

| Prescriptive | Outcome |
|---|---|
| "Audit every unit test in tests/unit/ and run them 5 times to find flaky tests. Record results in results.txt. Then start a new agent to check each result." | "Fix the root causes for all our flakies. Use the data from CI to find flakes. Be exhaustive. Do it weekly." |

Ask for the larger version of the task. "Fix this test" becomes "fix the failing tests in this suite and keep them fixed". For a system design, ask Claude to bring you the architecture decisions as it works.

The example pair comes from [Boris Cherny's December 2026 thread](https://x.com/bcherny/status/2135821781680509089) on how he uses Claude Code.

## Verification

Give Claude a way to test its work end to end: a browser, a simulator, or a container that runs the service. In Claude Code, `/verify` builds and runs the app to confirm a change. It records the steps that worked in `.claude/skills/verify/SKILL.md` at the repository root, or in the package directory in a monorepo. When a session starts with a project `verify` skill in place, Claude Code tells Claude to run it before each commit, except for changes to docs or tests. This needs v2.1.286 or later.

## Scheduled maintenance

A scheduled task runs a saved prompt in the cloud on a schedule, on an API call or on a GitHub event. `/loop` and desktop scheduled tasks run on your machine. Give each task a measured target and a check. An example from the same thread: "optimize 90th percentile ci time to be <5 mins, and keep tuning it weekly".

## Review in the pipeline

`/code-review <effort>` reviews the current diff or a pull request from a session. Effort runs from `low` to `max`, and `ultra` starts a deeper review in the cloud. The review follows `CLAUDE.md` and a root `REVIEW.md`. On Team and Enterprise plans, Claude Ship runs Code Review, PR Steward and Claude Approvals on GitHub pull requests.

## Agent = Model + Harness

Frontier models converged. The wrapper decides your experience now: hooks, memory, review loops, effort routing, and orchestration. Every pattern below spends its budget on the harness, not on chasing a bigger model. See [`models-2026.md`](models-2026.md) for the tier and effort routing that underpins these.

## Multi-agent orchestration

The loudest 2026 shift: stop running one agent, start running a fleet.

- **Role separation.** One agent plans, a second implements, a third reviews. A fresh reviewer catches requirement misreads that the planner baked in. Wire this onto the existing `orchestrator` and `reviewer` agents.
- **Fan-out at scale.** Spin up N agents against independent workstreams (files, tests, candidates) and collect. The bottleneck becomes coordination, not compute - which is what the next two patterns solve. For local agents, pair with `parallel-worktrees` so parallel agents do not collide on the working tree.
- **Model + effort routing per agent.** Grunt agents (search, fetch, scan) run Haiku at `low` effort; the reasoning agent runs Opus/Sonnet at `high`/`xhigh`. This is the single biggest cost lever in a fleet.

## Agent Teams

When workers must coordinate mid-task, independent subagents are not enough. Agent Teams share a task list and message each other directly.

- Use **subagents** when the tasks are independent (fan-out, isolated reads).
- Use **Agent Teams** when the workers need to hand off, react to each other, or converge on a shared list.

## Checkpoints

State is snapshotted automatically before changes, so an agent run can be rewound instead of manually reverted. Treat a checkpoint as the cheap undo that lets a fleet take bigger swings - it lowers the cost of a bad autonomous step.

## Backgrounded commands

Long-running shell commands run detached; the agent is notified on completion and polls output without blocking the conversation. Use this for builds, test suites, and watchers so the main loop keeps moving while work runs.

## Context management for long runs

Long-horizon runs exhaust context. Three levers, often used together:

- **Compaction** - summarizes earlier history server-side as you approach the window.
- **Context editing** - clears stale tool results and thinking blocks without summarizing.
- **Memory** - persists learnings across sessions to a file the agent re-reads. This maps directly onto the Split Memory pattern (`AGENTS.md` / `SOUL.md` / `LEARNED.md`).

## Skills and commands unified

Slash commands and skills merged. Files under `commands/` still work, but skills-first is the recommended shape: a skill gets a `/slash` interface plus autonomous invocation and can carry helper files. Plugins remain the distribution layer - a versioned bundle of skills, subagents, commands, and hooks installed with one command. Rule of thumb: prompt template -> command; real logic or helper files -> skill; isolated parallel work -> subagent; enforce a rule with code -> hook.

## Interop: MCP everywhere, ACP between agents

- **MCP** is now universal across the major agents - one server works across all of them with the same setup. Claude Code defers MCP tool definitions until it needs them, and claude.ai connectors reach cloud sessions and Project threads. Audit yours with `mcp-audit`. Its [MCP changes](../skills/mcp-audit/references/mcp-changes.md) page lists the client features and the 2026-07-28 protocol revision.
- **ACP (Agent Client Protocol)** is the emerging agent-to-IDE standard: it lets different agents run inside the same host. Portable config beats per-tool lock-in - keep skills and rules translatable rather than pinned to one agent.

## Context-file craft

The cheapest high-leverage upgrade people share is a well-tuned single context file that makes the agent stop guessing and ask when unclear. This is the `self-correction` and Split Memory story - invest in the context file before reaching for heavier machinery.

Some teams also keep their product principles, design principles and threat model in the repository, for example `docs/PRODUCT.md`, `docs/DESIGN.md` and `docs/SECURITY.md`. Claude Code does not load these files on its own, so point to them from `CLAUDE.md`. A written threat model tells the agent which risks matter, and it stops the agent from treating every change as a security risk.
