---
description: Turn one user-visible requirement into a tested change and check what must stay the same.
argument-hint: <feature or defect and any constraints>
---

# Develop a change

Work on the request in `$ARGUMENTS`. Follow the [Pro Workflow skill](../skills/pro-workflow/SKILL.md) for the development steps. Respect review-only requests and approval boundaries.

1. **Before editing**, identify the user's path through the product, the expected result and a nearby case that protects existing behavior. Inspect relevant project instructions, pending edits, dependencies and tests. Share the plan when the change spans several components or has a significant tradeoff.
2. **During the change**, reproduce the problem or capture the existing behavior. Choose a small implementation and check it at each meaningful milestone. Investigate uncertainty directly. If blocked, continue independent work and explain what evidence or decision is missing.
3. **Before reporting**, inspect the final diff. Verify suspected issues against the source, including failure paths and interactions with existing edits. Run the relevant project checks independently on the final state. When the project has a `verify` skill, run it on the final state too. Include command results, test counts and anything unverified.
4. **After verification**, give the outcome and any remaining limitation. Offer a handoff only if work remains. Do not commit, push, open a PR or persist a rule unless the request or project instructions authorize it.

For example, a request to prevent duplicate deliveries should test both a repeated request and two different requests with identical content. A fix that discards legitimate deliveries fails the second case.
