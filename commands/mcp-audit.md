---
description: Audit MCP servers and connectors for missing context, duplicate function, trust and measured context cost.
argument-hint: <task that lacked a tool, or a server to check>
---

# Audit MCP servers

Audit the MCP setup for the request in `$ARGUMENTS`. Follow the [MCP audit skill](../skills/mcp-audit/SKILL.md).

1. **Find the gap.** Name the information Claude needed and did not have. Match it to a server or connector.
2. **Check the reach.** State which sessions load each server: local, cloud session, Project thread or scheduled task.
3. **Measure the cost.** Read the MCP tools line in `/context`. Report tools that load upfront and the setting that causes it.
4. **Check trust.** Name an owner for each server. Report event subscriptions, channels and server-provided skills from servers the user did not review.
5. **Report.** Give one line for each server: keep, turn off, move or add, with the reason.

Change no configuration without the user's confirmation.
