---
name: scheduled-maintenance
description: Chooses recurring maintenance work for a repository and writes each task as an outcome prompt with a measured target and a check. Use when the user wants routines, scheduled tasks or a recurring job for flaky tests, dead code, CI time, bundle size or docs.
user-invocable: true
---

# Scheduled maintenance

Choose the maintenance that this repository needs. Then write each task so that it can run without you.

> $scheduled-maintenance Our CI is slow and two tests fail at random. Set up weekly tasks for both.

A useful result is two prompts. Each prompt names a target, the data to use and the check, and each is ready for the scheduler.

## Find the work

Read the repository for evidence before you propose a task.

| Task | Evidence that the repository needs it |
|---|---|
| Fix flaky tests | CI runs that pass on a retry. A retry list or a quarantine list. |
| Hold CI time | Run durations in the CI history. One job that takes most of the time. |
| Remove dead code | Exports with no importer. Feature flags that are on for everyone. |
| Reduce bundle or image size | A size report, or build output that grew across releases. |
| Keep docs current | Merged changes to an API that the docs describe. |
| Find crashes | Entry points that parse outside input and have no fuzz tests. |

Propose the tasks that the evidence supports. Name the tasks that you left out and say why.

## Write each task

Write each task as an outcome. Leave the order of the steps to the agent that runs it.

| Part | Example |
|---|---|
| Outcome and target | Hold 90th percentile CI time under 5 minutes. |
| Evidence to use | The CI run history for the default branch. |
| Limits | Do not remove tests. Open a pull request. Do not push to the default branch. |
| Check | Measure the same percentile after the change. Run the project's `verify` skill. |
| Report | The measurement before and after, the pull request link and the work that remains. |

A complete prompt can be short: "Fix the root causes of our flaky tests. Use the CI data to find them. Be exhaustive. Open one pull request for each cause."

An unattended task needs a check that it can run by itself. If the project has no way to verify a change end to end, set that up first.

## Give the task to a scheduler

Show the prompts and the proposed schedule. Create a task only after the user confirms.

| Host | How |
|---|---|
| Claude Code, in the cloud | `/schedule` with a description, such as `/schedule weekly flaky test fix on Monday at 9am`. |
| Claude Code, on this machine | A desktop scheduled task, or `/loop` in an open session. |
| One session that works to a target | `/goal <condition>`. Claude continues until the condition holds. |
| Other agents or CI | Save the prompt in the repository. Run it from a cron job or a CI schedule. |

A cloud run starts from a fresh clone. It does not have your local files or the tools that only your machine has. Name the connectors and the setup that the task needs.

## Review the tasks

Check each task after its first two runs. Keep the task when the measurement improved or its pull requests merged. In other cases, change the prompt or stop the task.
