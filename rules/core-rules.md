# Core Rules

Universal rules for any project. Add to CLAUDE.md or use as reference.

## Quality
- Run lint/typecheck before commit
- Test affected code
- No console.log in production
- No hardcoded secrets

## Git
- Atomic commits
- Descriptive messages
- Feature branches, not main
- Review before push

## Context
- Read before edit — never write a file you haven't read
- No re-reads — don't re-read unchanged files
- Plan before multi-file
- Compact at milestones
- Connect the tools the work needs. Remove duplicate or untrusted MCP servers
- One-pass discipline: write complete solution, run the applicable checks, stop if green
- Stop on evidence: the requested outcome holds and each applicable check passes

## Learning
- Capture corrections: [LEARN] Category: Rule
- Update LEARNED.md
- Patterns compound over time

## Communication
- Concise > verbose
- Action > explanation
- Ask when unclear
- Acknowledge mistakes
- No sycophantic openers ("Sure!", "Great question!")
- No closing fluff ("Let me know if you need anything!")
- No prompt restatement before answering
- Code first, explanation after (only if non-obvious)
- ASCII only: -- not em dashes, " not smart quotes

## Performance
- Haiku for quick tasks
- Sonnet for features
- Opus for architecture
- Opus+Thinking for hard bugs

## Claude Code Mastery
Docs: https://code.claude.com/docs/
- Use plan mode for multi-file changes
- Write CLAUDE.md with structure, conventions, rules
- Manage context: /compact at task boundaries, /context to check usage
- Prompts state the outcome, the evidence to use, the limits and the check. Leave the steps to the agent
- Build skills for repeated workflows (>3 repetitions)
- Delegate to subagents for parallel exploration
- Give Claude the tools your team uses. Check `/context` before removing a server for size
- Use hooks for automated quality gates
- Review security model before handling sensitive data
- See references/claude-code-resources.md for full guide
