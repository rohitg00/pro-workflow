---
description: Diagnose the Pro Workflow plugin and run an isolated check of rule capture, wiki search and Git controls.
---

# Diagnose Pro Workflow

Start with the user's symptom. Report what you can reproduce. Keep credentials, local settings, saved rules and private wiki content out of the report.

## Locate the installation

- In Claude Code, use `claude plugin list --json` to find the enabled `pro-workflow@pro-workflow` entry and its `installPath`. If loaded with `claude --plugin-dir`, use that checkout. Check which installation the current session actually uses.
- For a source checkout, work from the directory containing `.claude-plugin/plugin.json` and `scripts/check-local-workflow.js`.
- A standalone skill installation gives the agent that skill's instructions and bundled files. Plugin commands, hooks and the shared database require the full installation. If this is a standalone install, verify the requested skill itself and report plugin checks as unavailable.

## Run the offline check

From the trusted plugin directory or checkout, run this with Node.js 22 and Bash available.

```sh
node scripts/check-local-workflow.js
```

Expect exit code 0 and three passing checks.

1. The commit, Git and secret guards each accept a harmless sample and reject a blocked one. The command strings are test data.
2. The capture hook saves a rule in a temporary home. A separate process finds the exact rule by keyword and gets no matches for an unrelated term.
3. The wiki tools create a temporary personal wiki with the project layout, index a page and verify a matching query and an empty result.

The check uses disposable files and needs no provider keys. It tests the installed code in isolation. Confirm live hook delivery and the user's actual data separately.

If dependencies or compiled files are missing, identify the affected installation. The setup commands there are `npm ci` and `npm run build`. A diagnosis alone does not authorize a reinstall. Rerun the check after setup. Record the failed step and mark any steps it prevented as unverified.

## Investigate the reported symptom

| Symptom | Check |
|---|---|
| Commands missing | Confirm the plugin is enabled in the current scope. After an install or update, reload plugins or start a fresh session. Use namespaced commands such as `/pro-workflow:handoff`. |
| Hooks seem inactive | Inspect the active hook registrations and a relevant event in the host. Compare the event and matcher with `hooks/hooks.json`. A script passing its fixture alone cannot establish live delivery. |
| A rule or wiki page is missing | Check the active home and wiki scope. If the user requested a live lookup, use the exact keyword and the correct wiki slug. Distinguish a successful empty search from a missing database, failed command or stale index. |
| Research appears idle | Check whether the wiki opts in, whether `~/.pro-workflow/STOP` exists and whether a scheduler runs research. Leave the stop file and settings untouched. |
| Provider tools unavailable | Check whether the `providers` server is connected. For configuration status, use `run_provider_task` with `{"task":"council","args":["providers"]}` or the standalone `node skills/llm-council/scripts/council.js providers`. Report configured status only. |
| Context or permissions | Check `/context`, relevant project instructions, enabled MCP tools and effective permission rules. Identify a specific conflict before suggesting changes. |
| Unexpected Git state | Use `git status --short` and inspect the branch. Preserve pending edits and stashes. |
| A change passes the checks and fails in the app | If the project has a `verify` skill at `.claude/skills/verify/SKILL.md`, run it on the failing path and report a run that does not start. Without one, start the app and exercise the failing path by hand. `/pro-workflow:auto-setup` covers the setup. |

## Report

Lead with the first reproducible problem or the checks that passed. Distinguish failed, unavailable and unverified checks. Include one next action and how to confirm it worked. A passing isolated check alone cannot establish that a live account, session or database is healthy.
