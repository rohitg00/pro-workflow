# MCP changes

Checked against the Claude Code MCP documentation and the MCP specification on 2026-12-24. Each version number is the minimum Claude Code version that the documentation states.

## In Claude Code

| Change | What it means for an audit |
|---|---|
| Tool search is on by default | Tool definitions load on demand. A count of servers or tools is no longer a useful limit. |
| `alwaysLoad` on a server entry | `true` loads the server's tools upfront. `false` keeps them deferred (v2.1.287). |
| claude.ai connectors | One connection reaches local sessions, cloud sessions and Project threads. `claude mcp add --web` adds one (v2.1.330). |
| On and off switch in `/mcp` | Turns a server off for a project and keeps its configuration. |
| MCP tasks | A server runs a long job itself while Claude continues to work (v2.1.304). |
| MCP events, public beta | Claude subscribes to a server event and starts work when it arrives (v2.1.345). |
| Channels | A server pushes messages such as CI results into the session. |
| Skills from MCP servers | A server provides skills with its tools (v2.1.331). |
| Elicitation | A server asks the user for input during a task, in a form or through a link. |
| v2 client runtime | From v2.1.323, Claude Code connects through the v2 runtime. It uses revision 2026-07-28 with servers that support it and the earlier handshake with the others. |
| Output limits | A result above 25,000 tokens goes to a file. An HTTP or SSE response above 16 MiB fails. |

## In the protocol, revision 2026-07-28

The revision before it is 2025-11-25.

- The protocol is stateless. The revision removes the `initialize` handshake and the `Mcp-Session-Id` header. Each request carries its protocol version and client capabilities in `_meta`.
- A server implements `server/discover` to state its versions, capabilities and identity.
- `subscriptions/listen` replaces the HTTP GET stream and `resources/subscribe`.
- Tasks move out of the core protocol into the `io.modelcontextprotocol/tasks` extension. A client polls with `tasks/get`.
- A server that needs input returns `resultType: "input_required"`. The client supplies the input and sends the request again. This pattern replaces server-initiated requests such as `elicitation/create`.
- Roots, Sampling and Logging are deprecated. Pass paths as tool parameters, call the model provider directly, and write logs to `stderr` or OpenTelemetry.
- The revision removes `ping`, `logging/setLevel` and SSE stream resumption.

## If you maintain a server

- Return tools from `tools/list` in a stable order. Clients cache the list.
- Set `readOnlyHint` on a tool that changes nothing. Set `idempotentHint` on a tool that is safe to call twice. Claude Code can then repeat a call that a closed connection interrupted.
- Keep the full tool name, such as `mcp__<server>__<tool>`, at 128 characters or fewer. Claude Code leaves out a tool with a longer name.
- Return large results in pages, and stay under the output limits above.
- Mark a consent step with `_meta["anthropic/requiresUserInteraction"]` set to `true`. Claude Code then prompts on every call.
- Use the tasks extension for a job that runs for minutes.

## Sources

- https://code.claude.com/docs/en/mcp
- https://modelcontextprotocol.io/specification/2026-07-28/changelog
