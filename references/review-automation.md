# Review Automation

Checked against code.claude.com/docs on 2026-12-24.

Review can run in three places.

| Where | What runs | Use it for |
|---|---|---|
| In a Claude Code session | `/code-review <effort>` | A review of your own diff before you push. |
| On GitHub pull requests | Claude Ship: Code Review, PR Steward and Claude Approvals | Every pull request in a repository. Team and Enterprise plans. |
| In any agent | The pro-workflow `reviewer` agent | Codex, Cursor and sessions without the built-in review. |

## In a session

`/code-review` reviews the current diff. Add a pull request number, a branch or a path to review something else.

- Effort runs from `low` to `max`. At `low`, the review reports the findings it is most confident in. `ultra` starts a deeper review in the cloud.
- `--fix` applies the findings to the working tree. `--comment` posts them on the pull request.
- The review follows `CLAUDE.md` and the root `REVIEW.md` on the default branch.

## REVIEW.md

Put the rules that apply only to review in a root `REVIEW.md`: what to flag, what to ignore and the checks that matter for this codebase. Rules for writing code stay in `CLAUDE.md`.

## On pull requests

Claude Ship is a set of agents for GitHub pull requests.

- Code Review looks for logic errors, security problems and broken edge cases.
- PR Steward works on review feedback and failing checks.
- Claude Approvals checks a pull request against a policy in `.claude/approvals.yml`.

Your settings and your GitHub branch rules decide what merges.

## With pro-workflow

- The [`reviewer` agent](../agents/reviewer.md) verifies each finding against the code before it reports. Use it where the built-in review is not available.
- [`/pro-workflow:commit`](../commands/commit.md) scans staged changes for debug statements, secrets and leftover test code. The scan does not review the logic.
- A project `verify` skill lets a reviewer confirm a finding in the running app.

## Sources

- https://code.claude.com/docs/en/code-review-local
- https://code.claude.com/docs/en/claude-ship
