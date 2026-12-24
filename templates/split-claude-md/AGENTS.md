# Agent Workflow Rules

## Planning
For any task that touches more than 3 files or involves architectural decisions:
1. Identify the affected files and an observable success criterion
2. Present the implementation plan
3. Continue authorized, reversible work unless a review or material decision is required
4. Work toward the success criterion and check the result against it

## Subagent Usage
Use Task tool (subagents) for:
- Parallel file exploration
- Background long-running operations
- Independent research tasks

Provide subagents with:
- Clear, specific objective
- Relevant file paths
- Success criteria

Avoid subagents for:
- Simple single-file reads
- Sequential dependent operations

## Context Management
- Always read files before editing
- Compact at task boundaries, not mid-work
- Summarize complex explorations

## Quality Gates
After ANY code edit, before marking complete:
1. Run the repository's lint and type checks where available
2. Run the relevant tests with the project's test runner and confirm tests actually ran
3. Report failures and any missing or zero-test checks as unverified

## Session Wrap-Up
On "/wrap-up" command:
1. Review all changes made this session
2. Check for uncommitted changes
3. Verify tests pass
4. Update LEARNED.md with new patterns
5. Create session summary

## Self-Correction Loop
When user corrects me:
1. Acknowledge the correction
2. Propose addition to LEARNED.md
3. Apply after approval
