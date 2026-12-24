---
name: mcp-audit
description: Audits MCP servers and connectors for missing context, duplicate function, trust and measured context cost. Use when a task lacked a tool, before adding a server, or when `/context` shows a large MCP share.
user-invocable: true
---

# MCP audit

Give Claude the tools your team works in. Then remove the servers that duplicate another one or that you do not trust.

> $mcp-audit Claude guessed at the cause of the checkout alert. It could not read the logs.

A useful result names the missing source, the place to connect it and one server to turn off.

## Find the missing context

1. Start from a task that went wrong. Ask which information Claude needed and did not have.
2. List the sources your team uses for that information. Common sources are the issue tracker, CI results, logs and metrics, the data warehouse, team chat and design documents.
3. List what is connected. In Claude Code, `/mcp` shows each server, its state and its tool count. From a terminal, run `claude mcp list`.
4. Match each missing source to a server or connector. Report a source with no match as a gap.

## Choose where the server lives

A server helps only in the sessions that load it.

| Configuration | Sessions that load it |
|---|---|
| Project `.mcp.json` | Local sessions, after approval. A cloud session started on that one repository. |
| Local or user scope in `~/.claude.json` | Sessions on your machine only. |
| claude.ai connector | Local sessions, cloud sessions and Project threads. A scheduled task uses the connectors you select for it. |

Project threads and Claude Tag sessions do not load `.mcp.json`. Use a connector for them. Add one at claude.ai/customize/connectors, or run `claude mcp add --web <name> <https-url>`.

## Measure the cost

Claude Code defers MCP tool definitions by default. Only tool names and server instructions load at session start. A connected server costs little context until Claude uses it.

1. Run `/context`. Tools marked `(deferred)` or `(loaded on-demand)` are not in the context yet.
2. Find tools that load upfront. Causes are `"alwaysLoad": true` on a server entry, `ENABLE_TOOL_SEARCH=false`, or a model or provider without tool search.
3. Keep `alwaysLoad` only for a few tools that Claude needs on every turn.
4. Check large results. An MCP tool result above 25,000 tokens goes to a file. `MAX_MCP_OUTPUT_TOKENS` changes that limit.

Other agents can load every tool definition upfront. Measure the cost in that agent before you apply these steps.

## Check trust

- Name an owner for each server. A server acts with the credentials you gave it.
- Review a project server before you approve it. `enabledMcpjsonServers` and `disabledMcpjsonServers` record the decision.
- Subscribe to MCP events and channels only from servers you trust. An event can carry text that another person wrote to steer Claude.
- Treat a skill that a server provides as third-party instructions. Read it before you allow it.
- Expect a prompt on every call for a tool that requires approval, in auto mode as well. The server author marked that prompt as a consent step.

## Report

Give one line for each server: keep, turn off, move or add, with the reason. Turn a server off in the `/mcp` panel. The panel keeps its configuration. Change no configuration without the user's confirmation.

For recent client and protocol changes, see [MCP changes](references/mcp-changes.md).
