---
name: pro-workflow
description: Guides a coding change from a concrete user scenario through implementation, verification and handoff. Use when the user asks for Pro Workflow, wants a development plan carried through to a tested change or needs a repeatable way to verify a fix.
---

# Pro Workflow

Start with the behavior the user cares about. End with evidence they can check. A small task can take one pass through this workflow.

> $pro-workflow Fix duplicate reminders after reconnecting. Keep the existing offline behavior.

A useful check would disconnect, queue one reminder, reconnect twice and count deliveries. A separate check would queue two different reminders and make sure both still arrive.

## Set the scope

Read the request, project instructions and relevant source. Check the current branch and pending edits if this is a Git checkout. Protect work that was already there.

- For an explanation, trace the behavior and answer directly.
- For review only, report reproducible findings and stop before editing.
- For a change, name the observable result and one nearby behavior that must survive. Ask only about choices that materially change the result. Continue independent work while an answer is pending.

## Follow one case through the system

1. Start at the user's entry point. Trace a representative input through the actual code to the visible result. Find a test or fixture that already exercises part of that path.
2. Establish the baseline. For a defect, reproduce it and identify the first point where actual and expected behavior diverge. A broken environment is a separate problem. Record what you could verify.
3. Choose the smallest change that explains the difference. Prefer an existing boundary over a new layer. If several decisions interact, give a brief plan with the affected files and verification steps. Honor requests to approve a plan first.
4. Implement within scope. When practical, add a test that fails for the observed reason. Work in small slices. Divide independent investigations by question and edits by file ownership. Review the combined diff yourself.
5. Repeat the original case and the nearby case on the final state. Run the project's applicable checks. Use the project's `verify` skill when one exists. Inspect what the user receives, including the built command, response or rendered result when relevant.

For a worked example, see [a retry that delivers twice](examples/reconnect.md).

## Use capabilities that are present

This skill works on its own. Use project files, available tools and the current conversation. The following are optional shortcuts when installed.

| Need | Available shortcut | Without it |
|---|---|---|
| Understand an unfamiliar path | `module-map` | Trace the first caller and the final state change. |
| Check a change in the running app | A project `verify` skill, or `/verify` in Claude Code | Start the app and exercise the changed path. Record the steps that worked. |
| Find an earlier decision | `/pro-workflow:replay` | Check local guidance and relevant history. Confirm it still applies. |
| Save a correction the user wants to keep | `/pro-workflow:learn save` | Propose a scoped rule in plain text. Confirm its destination before saving. |
| Continue in another session | `session-handoff` | Give the revision, pending edits, evidence and next safe step inline. |

Do not install dependencies for unrelated features, overwrite settings, or enable hooks just to use this workflow. Keep credentials and private project details out of shared reports. Commit, publish or change persistent settings only with authorization.

## Close with evidence

Report the change, the checks and any remaining risk. For each important result, state what ran, where it ran and what you observed. Distinguish a failed check from a skipped check or an unavailable environment. A zero-test run gives no evidence of behavior.

When the checkout or relevant configuration changes, repeat affected checks. If you cannot repeat one, say what the earlier result covered and what remains unverified.
