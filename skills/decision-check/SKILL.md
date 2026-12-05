---
name: decision-check
description: Search the repo's and the organisation's decision records (ADRs) before making or proposing a design, technology, security or convention choice, and record important new decisions. Use when a task involves choosing an approach, when the developer asks "how do we do X here" or "is it decided", or before changing anything an ADR might govern.
---

# Decision check

Accepted decisions are binding. Find them **before** you design, and never contradict one
silently.

```bash
DEC="node ${CLAUDE_PLUGIN_ROOT}/tools/mi-decisions/cli.mjs"
```

## 1. Search before choosing

Ask in plain words. The search matches the title, the Decision section and the body:

```bash
$DEC search "who can see leads from another location"
$DEC for-path lib/security/secret-box.ts supabase/migrations/   # ADRs that govern files you'll touch
$DEC show ADR-0006                                              # full text of a hit
```

- Results come back as short briefs. Open the full ADR with `show` only when a brief is relevant.
- `[superseded]` results show what replaced them. Follow the replacement.
- Some legacy repos reuse numbers (e.g. two `ADR-0016` files). Those show as the file name;
  use that name with `show`.

## 2. Act on what you find

| Found | Do |
|---|---|
| An accepted ADR that answers the question | Follow it. Cite its id in your plan and the PR |
| An ADR your plan would contradict | Stop. Tell the developer which ADR and why. Changing it needs a new ADR that supersedes it |
| Only a `proposed` ADR | Treat it as direction, not law. Mention it |
| Nothing relevant | It is not decided yet. Go to step 3 if the choice matters |

## 3. Ask, then record

If the choice is hard to reverse, shapes long-term design, or has real trade-offs (ARCH-G01),
ask the developer with AskUserQuestion: 2–4 concrete options, with your recommendation first.
Then offer to record the answer:

```bash
$DEC new --title "Use pgmq for background jobs" --category technology
#   categories: architecture | technology | security | product_requirement | engineering_convention
```

Fill in Context, Decision (3–8 concrete bullets: the Quality Gate reads this section), Rationale
and Alternatives. New records start as `proposed`; the developer accepts one through review.
Small, temporary choices don't need a record.

## 4. Changing a decision

Never edit an accepted ADR's meaning. Create the new ADR, then link both:

```bash
$DEC supersede ADR-0011 --by ADR-0036
$DEC validate      # ids, statuses, Decision sections, supersede links
```

Organisation-wide decisions (`--scope organization`) are added by a PR to
ai-engineering-standards, not from an application repo.
