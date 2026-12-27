---
name: wiki-research-loop
description: Auto-grow a pro-workflow wiki by running a page-capped BFS research loop over pluggable source fetchers (web, arXiv, GitHub). Each iteration pops a seed from the queue, fetches search snippets, arXiv abstracts and GitHub repository descriptions, drafts a wiki page from them, scores its novelty against existing pages, enqueues follow-up seeds. Halts on page cap, budget cap, a fetcher fault, convergence, the kill switch, or an empty queue. Use when the user says "research <topic>", "grow the <slug> wiki", "auto-research", or wants a wiki extended from search results.
user-invocable: true
---

# Wiki Research Loop

Driver that turns a wiki into an auto-grown knowledge base. Layers on top of `wiki-builder` and `wiki-query`.

The loop does not open result pages and has no model step. It builds each page from what the fetchers return: search snippets, arXiv abstracts and GitHub repository descriptions. Read each page as leads to check against its listed sources. The `[^src-N]` marker after a claim only numbers the claim: the page has no footnote for it and the loop adds no row to `sources.md`.

## Loop semantics

```
seed-queue (pending) -> next-seed
  -> add up the estimateCost of the fetchers that match; past budget_usd -> seed back to pending, halt
  -> fetch up to 3 results per fetcher (web | arxiv | github)
  -> extract claims: the first 8 sentences of each result, keeping those of 40 to 400 characters
  -> drop repeated claims within the page
  -> score novelty against every page already in the wiki
  -> write wiki/questions/<query-slug>.md and upsert the page (auto-FTS-index)
  -> enqueue up to 3 follow-up seeds (max-depth gate)
  -> mark seed done, failed or pending
  -> if page cap OR budget OR fetcher fault OR convergence OR kill-switch OR empty queue -> halt
```

## Halt conditions (any one trips)

- `max_pages_per_run` written
- The fetchers of the next seed would take the run past `budget_usd`
- Every fetcher the next seed could use is left out for a fault of its own (`halted: fetcher-error`)
- No pending seed is left. A seed deeper than `max_depth` is closed without a fetch, and follow-ups past `max_depth` are not queued.
- 3 consecutive pages in one run each add < 5 % new words (convergence)
- File `~/.pro-workflow/STOP` exists (operator kill-switch)
- `wiki.config.md` `auto_research.enabled` is not `true` (`--force` overrides it for one run)
- Wiki `private: true` AND any non-local fetcher selected

## Commands

In a plugin session, call the `providers` MCP server's `run_provider_task` tool with `task: "research"` and the runner arguments below, for example `args: ["run", "agent-memory", "--fetchers", "github"]`. Its optional GitHub token comes from the plugin configuration dialog. The direct CLI uses `PRO_WORKFLOW_GITHUB_TOKEN` when explicitly supplied. Never retrieve tokens from existing machine credentials.

```
node $SKILL_ROOT/scripts/research-loop.js run <slug> [--max-pages N] [--max-depth N] [--budget-usd 0.50] [--fetchers web,arxiv,github] [--force]
node $SKILL_ROOT/scripts/research-loop.js seed <slug> "<query>" [--depth 0] [--parent-id N]
node $SKILL_ROOT/scripts/research-loop.js seeds <slug> [--status pending|active|done|failed]
node $SKILL_ROOT/scripts/research-loop.js cancel <slug>
node $SKILL_ROOT/scripts/research-loop.js status
```

CLI flags override `wiki.config.md` for one run only. A flag takes its value after a space or after `=`. `--force` forces a run alone or with the value `true`.

## Source fetchers

Pluggable. Each lives at `scripts/source-fetchers/<name>.js`. Interface:

```js
module.exports = {
  name: 'web',
  match: (q) => true,                       // is this fetcher useful?
  estimateCost: (q) => ({ usd: 0, tokens: 0 }),
  fetch: async (q, opts) => [               // returns RawDoc[]
    { url, title, content, fetched_at }
  ]
};
```

Built-in:
- **`web.js`**: one request to DuckDuckGo Lite (`https://lite.duckduckgo.com/lite/`), sent from your machine with Node's `https` module. Returns the title, URL and search snippet of each result. It does not open the result pages and does not use `WebFetch`.
- **`arxiv.js`**: `https://export.arxiv.org/api/query` (free, public, no key). Returns title, abstract, URL and publication date.
- **`github.js`**: `https://api.github.com/search/repositories`, sorted by stars. Returns each repository's name, description, star count and language. It does not read the README. Uses the explicitly configured GitHub token, otherwise the unauthenticated rate limit.

A built-in fetcher that gets a non-200 response or an error returns no results, and the run log shows `hits=0`.

Standalone CLI runs load custom fetchers from `~/.pro-workflow/fetchers/<name>.js`. The plugin MCP server uses only bundled fetchers so configured tokens are not handed to user-supplied modules.

## Budget enforcement

Before it fetches for a seed, the loop adds up the `estimateCost` of every fetcher that matches the seed. If the run total plus that sum would pass `budget_usd`, no fetcher is called for the seed, the run ends with `halted: budget`, and the seed goes back to `pending`. So a run never pays for some of a seed's fetchers and then halts on the budget. The three built-in fetchers report a cost of 0, so the budget only matters for a custom fetcher that reports a cost.

The next run claims that seed first. If the fetchers of one seed cost more than `budget_usd`, no run gets past that seed until the budget is raised.

The loop reads only `usd` from `estimateCost` and ignores `tokens`. A fetcher with no `estimateCost`, or an estimate with no `usd`, counts as free. A `usd` that is not a number of 0 or more, such as `"0.5"` or `-1`, leaves that fetcher out of the seed, with an `ERROR` line in the run log. When that leaves a seed with no fetcher to use, the run ends with `halted: fetcher-error` and the seed goes back to `pending`, so a fault in a fetcher does not close the queue as failed. The next run claims that seed first, so no run gets past it until the fetcher is fixed.

Per-run overrides via env: `WIKI_LOOP_BUDGET_USD`, `WIKI_LOOP_MAX_PAGES`, `WIKI_LOOP_MAX_DEPTH`. An env value sits between a CLI flag and `wiki.config.md`. A limit of 0 in `wiki.config.md` is used as written unless a flag or an env value replaces it: `max_pages_per_run: 0` writes no page and the cron tick skips that wiki, `max_depth: 0` queues no follow-up seed, and `budget_usd: 0` stops before the first seed whose fetchers report a cost. Max pages and max depth take a whole number of 0 or more, and the budget a number of 0 or more. Any other value, such as `2oops` or `-1`, ends the run with an error before any fetch. An empty value after `=` (`--max-pages=`), an empty env value, and an empty value or `false` in `wiki.config.md` count as not given: the next source or the default is used. A flag with nothing after it, or with an empty value after a space (`--max-pages ""`), ends the run with an error.

## Seed queue

SQLite-backed via `wiki_seeds` table:

| field | meaning |
|-------|---------|
| `query` | natural-language seed |
| `status` | `pending` -> `active` -> `done`\|`failed`. A halt on the budget or on `fetcher-error` returns the `active` seed to `pending`, unless a `cancel` closed it in the meantime |
| `parent_id` | seed that produced this one |
| `depth` | BFS depth from root |

Loop pops by `(depth ASC, created_at ASC)` so it explores breadth-first.

## Convergence detection

After each compiled page, the loop takes the words of four or more characters in the page's claims and measures the share that appears in no page already in the wiki's index: pages indexed before the run, whoever wrote them, and pages this run wrote. If that share is `< 5 %` for 3 consecutive pages in one run, halt and report `converged`. The count starts at zero in each run, so a run with `--max-pages` below 3, such as the cron tick, never reports `converged`.

## Kill switch

```
touch ~/.pro-workflow/STOP
```

Loop checks per-iteration and halts gracefully. Remove file to resume next run.

## Privacy guard

If `wiki.config.md` has `private: true`, a run that selects any fetcher not named `local` stops before it fetches and reports `halted: private`. No `local` fetcher is bundled, so a private wiki needs a custom `local` fetcher in a standalone CLI run.

## Reactive trigger

`scripts/file-changed.js`, the plugin's `FileChanged` hook script, queues the seed `verify edits in <path>` at depth 0 when the changed file is a page under `.claude/wikis/<slug>/wiki/` or `.pro-workflow/wikis/<slug>/wiki/` of a registered wiki. The plugin registers that hook for these file names only: `.env`, `.envrc`, `package.json`, `tsconfig.json`, `Cargo.toml`, `go.mod`, `pyproject.toml`. An edit to a wiki page therefore does not reach the script today.

## Cron tick

`scripts/research-tick.js`, in the plugin root, is launchable from any cron-style runner. It takes the first wiki that has `auto_research.enabled: true` and a pending seed, most recently registered wiki first, and runs `research-loop.js run <slug> --max-pages 1` with a 10 minute limit. The tick goes on to the next such wiki only when that run ended on its own and took no seed out of the queue: it failed before it claimed a seed, or it stopped with `halted: budget`, `halted: private` or `halted: fetcher-error`. Any other run ends the tick, so one tick fetches for one wiki at most. That includes a run that fails after it took a seed, and a run that the tick kills at the limit, which can leave its seed `active`. After a run that refused, the tick starts another wiki only while it has been going for less than 10 minutes. That is a rule for the start of a run, so a tick can last up to about 20 minutes: keep ticks from overlapping, or leave that much time between them. The tick reads a wiki's `wiki.config.md` just before that wiki's run. It leaves out a wiki whose config it cannot read, or whose `max_pages_per_run` is not a whole number of 0 or more, and names that wiki in the tick log. It skips the run when the kill-switch file exists and appends one line per step to `~/.pro-workflow/tick.log`. The line for a finished run names an early stop, for example `halted=budget`. The tick prints one line of JSON. When it started a run, the line has `ran`, `exit`, `signal` and `halted` for the last wiki it started, `error` when that run could not start or was killed at the limit, and `refused` with every wiki that the tick went past because its run refused. When it started none, the line has `skipped` with `stop`, `no-target` or `loop-script`. No hook starts it.

## Output

A run that starts the loop writes these when it ends:

```
<wiki-root>/logs/research-<UTC-timestamp>.md   # human-readable run log
<wiki-root>/derived/run-<UTC-timestamp>.json   # structured stats
```

Run log lines:

```
[2026-05-08T10:42:01.120Z] seed-3 fetcher=arxiv hits=3
[2026-05-08T10:42:02.480Z] seed-3 fetcher=github hits=3
[2026-05-08T10:42:03.010Z] seed-3 fetcher=web hits=3
[2026-05-08T10:42:03.020Z] seed-3 compiled wiki/questions/memory-consolidation-in-agents.md novelty=0.57
```

A seed that does not fit the budget gets one `over budget` line and no `hits=` line: `[2026-05-08T10:42:04.000Z] seed-4 over budget: needs 0.2, spent 0.4 of 0.5, run halted`. A fetcher whose estimate is not valid still adds its own `ERROR` line before it. A seed with no fetcher left to use gets `seed-4 no fetcher left to use, run halted` after those `ERROR` lines.

## Integration with `wiki-query`

The loop saves each page with the store's `upsertWikiPage`. Database triggers keep the FTS5 index in step, so `wiki-query` can find the page.

## Status

Ships: loop driver, seed queue, web/arxiv/github fetchers, budget cap, convergence detector, kill-switch, manual `run` command, cron tick script.

Defers:
- Reading result pages (fetchers return snippets, abstracts and descriptions)
- A model compile step (pages come from the sentence filter above)
- Claim dedupe across pages, by FTS5 or by vectors
- LLM-judged claim novelty (current = token overlap)
- A hook registration that sends wiki page edits to the reactive trigger
