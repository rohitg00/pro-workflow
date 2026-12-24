---
name: principles-docs
description: Drafts product principles, design principles and a threat model as docs/PRODUCT.md, docs/DESIGN.md and docs/SECURITY.md, from the code and the user's answers. Use when an agent keeps making product, design or security choices that the team would not make.
user-invocable: true
---

# Principles docs

Write down how your team decides, so that an agent decides the same way. Without these documents, an agent uses general assumptions about how a product works.

> $principles-docs Claude keeps adding confirmation prompts and input checks to our internal CLI. Write down what we care about.

A useful result is a short `docs/SECURITY.md`. It says that the CLI runs on trusted machines with trusted input, and it names the two risks that do matter.

## Choose the documents

Write only the documents that a real decision needs. Start with the one behind the most corrections.

| Document | It answers | Write it when |
|---|---|---|
| `docs/PRODUCT.md` | Who the product is for, and which trade-offs the team makes. | The agent adds features or options that the team refuses. |
| `docs/DESIGN.md` | How the product looks, reads and behaves. | The agent's interface or wording does not match the product. |
| `docs/SECURITY.md` | What the team protects, from whom, and what is out of scope. | The agent treats every change as a risk, or misses a real risk. |

## Gather the content

1. Read what exists: the README, `CLAUDE.md` or `AGENTS.md`, other docs, past review comments and saved corrections. Reuse the team's words.
2. Find the decisions in the code. A pattern that repeats is a principle that someone already chose.
3. Ask the user only for what the code cannot show. Ask about one real trade-off at a time.
4. Record each decision with its reason. The reason lets an agent handle a case that the document does not name.

## Write the threat model

Without a threat model, an agent assumes the worst and adds protection that the product does not need. State these four things.

- What you protect, such as customer data, credentials or the release pipeline.
- Who can reach the system, and what each one can do.
- The risks that matter, each with the control that handles it.
- What is out of scope, as plain statements. Example: "Input from the config file is trusted. The operator wrote it."

## Deliver

- Start from the [product](templates/PRODUCT.md), [design](templates/DESIGN.md) and [security](templates/SECURITY.md) templates. Delete each section that has no content.
- Keep each document to one page. A principle that needs more is a specification and belongs in another file.
- Show the draft and get the user's agreement before you write a file. Update the relevant section of an existing file. Keep the rest of it.
- GitHub shows `docs/SECURITY.md` as the repository's security policy. If the repository has one, keep its reporting instructions and add the threat model as a section.
- Most agents do not load these files on their own. Propose one line for `CLAUDE.md` or `AGENTS.md` that points to them. In Claude Code, `@docs/SECURITY.md` in `CLAUDE.md` imports the file.
- Keep secrets, internal hostnames and open vulnerabilities out of these files.
