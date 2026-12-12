---
description: Prepare a session handoff or check a previous note against the current checkout.
---

# /handoff

Follow the [session handoff skill](../skills/session-handoff/SKILL.md). In the installed plugin, its directory is `${CLAUDE_PLUGIN_ROOT}/skills/session-handoff`. Use the skill's manual checks if Node.js or the helper is unavailable.

| Request | Result |
|---|---|
| `/handoff` | Dated progress note with checkout state, decisions, checks and a resume prompt |
| `/handoff --compact` | Short prompt with the fingerprint and outstanding risks |
| `/handoff --full` | Standard note plus reviewed diffs for the task |
| `/handoff` with a prior note | Compare the current state before relying on earlier results |

Use only evidence tied to this task. A recent timestamp in the shared database does not establish project or session ownership.

Return the note inline unless the user requests a file. If asked to save without a specific destination, append under `~/.pro-workflow/handoffs/` using a dated filename and a safe project slug. Keep prior entries and skip repeats. Report where the note was saved.
