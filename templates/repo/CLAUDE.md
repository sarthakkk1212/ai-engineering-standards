# <Repo name>

Shared MarketInk standards come from the `marketink` Claude Code plugin (version
pinned in `.ai/config.yaml`). This file holds only what is specific to THIS repo.
Target: under ~150 lines.

## What this repo is
- **Purpose:** <one or two lines>
- **Stack:** <e.g. Next.js 15 / TypeScript / Supabase>
- **Entry points:** <key folders>

## Repo-specific rules (always / never)
- <e.g. Never write to tables owned by another app in the shared Supabase project.>

## Decisions
ADRs live in `<docs/decisions>`. Check them before design changes. Never edit
an accepted ADR's meaning; supersede it with a new one.

## Commands
- Dev: `<pnpm dev>` · Tests: `<pnpm test>` · Types: `<pnpm type-check>`
- Quality Gate before a PR: `qg` (or `qg --no-ai` for the free checks)
