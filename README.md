# <img src="assets/logo.svg" width="36" height="36" alt=""> Pro Workflow

Pro Workflow gives Claude Code a searchable record of your coding decisions. Save a correction, find the reasoning behind it and hand the next session a concrete task.

Suppose you fixed a checkout bug last month. A payment timed out, the retry used a fresh key, and the customer got charged twice. Before you change that code again, [look up the rule](#save-a-correction-and-find-it-again) and [read the original decision](#search-project-notes).

## Choose an installation

| You want to | Start with |
|---|---|
| Keep rules and research across Claude Code sessions | The [plugin](#install-the-claude-code-plugin) includes commands, hooks and a local SQLite database. |
| Use a workflow in Codex, Cursor or another compatible agent | Install an [individual skill](#use-a-single-skill) such as `session-handoff`. |
| Run the wiki tools from a terminal | Follow the [source setup](#run-from-source) and use the local scripts. |

## Start with a task

| You want to | Try this |
|---|---|
| Understand a request path before editing | [Module map](skills/module-map/SKILL.md) traces callers, state changes and dependencies. |
| Fix a regression | [Pro Workflow](skills/pro-workflow/SKILL.md) follows the failing case and checks a nearby case that must keep working. |
| Pick up yesterday's work | [Session handoff](skills/session-handoff/SKILL.md) compares the current checkout with the saved state. |
| Check a full plugin installation | [Doctor](commands/doctor.md) tests rule capture and search using temporary data. |
| Keep CI time and flaky tests under control | [Scheduled maintenance](skills/scheduled-maintenance/SKILL.md) writes each recurring task with a measured target and a check. |
| Stop an agent from making choices your team would not make | [Principles docs](skills/principles-docs/SKILL.md) drafts product principles, design principles and a threat model. |

The [workflow guide](skills/skill-router/SKILL.md) lists every skill and plugin command by task.

## Install the Claude Code plugin

Run these commands in your terminal.

```sh
claude plugin marketplace add rohitg00/pro-workflow
claude plugin install pro-workflow@pro-workflow
claude plugin list
```

Check that `pro-workflow@pro-workflow` is enabled.

### Set up local storage

Use Node.js 22 and npm for the build. The rule examples use the `sqlite3` command-line tool, and wiki setup requires Bash.

Run `claude plugin list --json` and find the `installPath` for `pro-workflow@pro-workflow`. In that directory, run the following commands if `dist/db/store.js` or the dependencies are missing.

```sh
npm ci
npm run build
npm run db:init
```

The last command prints the database path. The default is `~/.pro-workflow/data.db`. Start a new Claude Code session or run `/reload-plugins`. If you use the bundled `providers` server, reconnect it after building.

### Verify the build

In the same plugin directory, run the offline check.

```sh
node scripts/check-local-workflow.js
```

It tests the Git and secret guards against sample inputs, retrieves a saved rule from a separate process, and checks wiki search with matching and unrelated terms. It uses temporary storage and needs no provider keys. To investigate live hook delivery, run `/pro-workflow:doctor` in Claude Code.

## Use a single skill

To try a handoff in Codex, run this in your project directory.

```sh
npx skills add rohitg00/pro-workflow --skill session-handoff --agent codex
```

In Codex, ask for a handoff before you stop work.

> $session-handoff Summarize the checkout changes. Include the tests that ran, the unresolved timeout case and the next command to run.

The [handoff skill](skills/session-handoff/SKILL.md) uses the current Git state to prepare a note for the next session. Each standalone skill includes its own instructions and any bundled resources. The Claude Code hooks, shared database and provider server require the full plugin or a source checkout.

To compare checkouts, follow the [checkpoint instructions](skills/session-handoff/SKILL.md#compare-the-checkout). The optional helper reads Git state and changed files. It returns a fingerprint and counts without printing file contents. A mismatch means earlier test results may be stale.

Use `npx skills add rohitg00/pro-workflow --list` to browse the available skills.

## Save a correction and find it again

For the checkout bug, the payment service uses a unique identifier to recognize repeated attempts at the same payment. This identifier is the *idempotency key*. Explain the fix to Claude Code, then save it for the next session.

1. Run `/pro-workflow:learn save` in Claude Code. Review the proposed rule and confirm it to save it in SQLite.
2. Run `/pro-workflow:search idempotency` to check what was saved.
3. In the next session, run `/pro-workflow:replay idempotency` before editing the code.

A useful rule names both the condition and the action.

```text
[LEARN] Testing: Reuse the same idempotency key when retrying a payment after a timeout.
```

The [learn command](commands/learn.md) asks for approval. The [Stop hook](scripts/learn-capture.js) can also save formatted `[LEARN]` blocks from assistant replies automatically. Keep secrets out of these blocks.

## Search project notes

Use a rule for the action. Use a wiki page for the decision, its evidence and any exceptions. Local keyword search works without a provider key.

Save this example as `retry.md` in the current directory.

```md
# Retrying checkout

Reuse the same idempotency key when retrying a payment after a timeout.
The first request might have succeeded even if the response never arrived.
```

Run these commands in Claude Code.

```text
/pro-workflow:wiki init checkout-notes --title "Checkout decisions" --flavor project
/pro-workflow:wiki page checkout-notes wiki/decisions/retry.md --from-file retry.md
/pro-workflow:wiki ask "idempotency" --wiki checkout-notes
/pro-workflow:wiki view checkout-notes
```

The search should return `wiki/decisions/retry.md` and a matching excerpt. The viewer writes a self-contained HTML file to `derived/viewer.html` inside the wiki.

The `page` command copies the input file. If you edit the original, run `page` again. If you edit pages inside the wiki, run `/pro-workflow:wiki reindex checkout-notes`.

| Location | What lives there |
|---|---|
| `~/.pro-workflow/data.db` | Saved rules, sessions and the wiki search index |
| `~/.pro-workflow/wikis/<slug>/` | Markdown and generated files for a personal wiki |
| `<project>/.claude/wikis/<slug>/` | Wiki files created with `--scope project` |

The `--flavor project` option selects a layout for decisions and runbooks. Add `--scope project` at creation time to keep the files in the repository. Both scopes use the same local database.

## Commands for daily work

| Task | Claude Code command |
|---|---|
| Plan a feature and check the implementation | [`/pro-workflow:develop`](commands/develop.md) |
| Review staged changes and prepare a commit | [`/pro-workflow:commit`](commands/commit.md) |
| Review permission requests and suggest changes | [`/pro-workflow:permission-tuner`](commands/permission-tuner.md) |
| Check progress and capture lessons before stopping | [`/pro-workflow:wrap-up`](commands/wrap-up.md) |
| Give the next session a place to resume | [`/pro-workflow:handoff`](commands/handoff.md) |

Browse [commands](commands/), [skills](skills/), [agent definitions](agents/) and [hook registrations](hooks/hooks.json). The [settings guide](references/settings-guide.md) explains where configuration takes effect.

## Optional research tools

- **Automated research** starts disabled. Enable it per wiki in `wiki.config.md`, then [queue a question and run a bounded search](skills/wiki-research-loop/SKILL.md). Create `~/.pro-workflow/STOP` to halt research loops.
- **Embeddings, model comparisons and surveys** use external providers. Configure only the providers you need. The [provider guide](references/provider-configuration.md) covers plugin settings and standalone credentials.
- **Correction hints** use phrase matching by default. You can enable [additional classifiers](references/system-one-classifiers.md) to detect more corrections and flag risky changes.

See the [wiki command reference](commands/wiki.md) for search options and exports. The [reference guides](references/) cover settings, context management and agent coordination.

## Run from source

With Git, Node.js 22, npm and Bash installed, run the following commands.

```sh
git clone https://github.com/rohitg00/pro-workflow.git
cd pro-workflow
npm ci
npm run build
npm run db:init
```

To load this checkout in Claude Code, run `claude --plugin-dir .`. To try the wiki from the terminal, put the same `retry.md` file in this directory and choose a fresh wiki name.

```sh
node skills/wiki-builder/scripts/wiki-cli.js init demo --title "Checkout decisions" --flavor project
node skills/wiki-builder/scripts/wiki-cli.js page demo wiki/decisions/retry.md --from-file retry.md
node skills/wiki-query/scripts/query.js search "idempotency" --wiki demo
```

Run `npm test` for the regression suite and `npx tsc --noEmit` for the type check. After building, run the integration tests and compare the actual installation against the workflow guide.

```sh
node --test scripts/integration/*.test.js
npm exec --yes --package=skills@1.10.1 -- node scripts/check-skills.js
```

The catalog check installs the skills in a temporary project and checks the plugin versions, invocation labels, command list and local links.

[Project settings](config.json) · [Example settings](settings.example.json) · [Project support](SPONSORS.md) · [Report an issue](https://github.com/rohitg00/pro-workflow/issues)

## Star history

<a href="https://star-history.com/#rohitg00/pro-workflow&Date">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=rohitg00/pro-workflow&type=Date&theme=dark" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=rohitg00/pro-workflow&type=Date" />
   <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=rohitg00/pro-workflow&type=Date" />
 </picture>
</a>
