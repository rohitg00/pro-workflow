---
name: bug-capture
description: Turns an observed defect into a reproducible issue draft in the project's language. Use when asked to capture, document, log or file a bug. A request to diagnose or fix a bug alone does not request an issue.
---

# Capture a bug

> $bug-capture Draft a report about reminders arriving twice after reconnecting. Don't file it.

Start with the report and the affected workflow. Read the relevant project vocabulary and, if available, the issue template. Record what the reporter observed separately from what you reproduced.

## Make the report useful

1. State what the user tried, what they expected and what happened. Record any known version, platform and frequency. Ask for missing details only when they affect reproduction or severity.
2. Trace one failing example and one nearby case that works. Use a safe test environment if available. Label untested steps as reported. Never invent a reproduction, root cause or severity.
3. Check for duplicates in the intended repository when access and scope permit. Use public product terms only. If a matching report exists, link it privately to the user. Adding a comment needs its own authorization.
4. Separate independent defects. If several symptoms follow the same action, keep them together. Draft a short title, reproduction steps, expected and observed behavior, and relevant context. Remove private data, credentials and internal conversations.

## Decide whether to publish

Return the draft by default. File only when the user authorized creating the issue and the destination is clear. Respect requests for review first. On a retry, check for an existing issue before creating another. Never open extra issues or post a comment just because a search found a related report.

Report the resulting URL only after verifying creation. If access fails, give the draft and the specific blocker. Do not claim the issue exists.
