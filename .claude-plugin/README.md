# Pro Workflow Plugin

Use the [setup guide](../README.md#install-the-claude-code-plugin) to install the plugin and build its local storage tools.

## Installation

```bash
# Add marketplace
/plugin marketplace add rohitg00/pro-workflow

# Install plugin
/plugin install pro-workflow@pro-workflow
```

Or via CLI:

```bash
claude plugin marketplace add rohitg00/pro-workflow
claude plugin install pro-workflow@pro-workflow
```

Or load directly:

```bash
claude --plugin-dir /path/to/pro-workflow
```

## Check the installation

From the installed plugin directory, run `node scripts/check-local-workflow.js` after the build. This uses a temporary database and needs no provider keys. Run `/pro-workflow:doctor` to investigate a live session.

Browse the [workflow guide](../skills/skill-router/SKILL.md), [agent definitions](../agents/) and [hook registrations](../hooks/hooks.json).

## Usage

After installation, skills are namespaced:

```
/pro-workflow:wrap-up    # End-of-session ritual
/pro-workflow:learn-rule # Capture correction to memory
/pro-workflow:parallel   # Worktree setup guide
```
