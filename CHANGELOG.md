# Changelog

All notable changes to the MarketInk AI Engineering Standards platform.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) · Versioning: SemVer (see `CONTRIBUTING.md`).

## [Unreleased]

### Changed
- **v2 Phase B: neutral core, `marketink` overlay, rule format v2.**
  - **Rule format v2 (compact):** every rule now has a `_Why:_` line and a meta line
    `_Level:_ · _Applies to:_ · _Source:_ · _Verify:_`. Each core rule cites a published source
    (OWASP Top 10:2025, ASVS 5.0, OWASP API Security Top 10 2023, OWASP Top 10 for LLM 2025,
    CWE, NIST SSDF, Twelve-Factor, Google SRE and engineering practices, official docs). Sources
    are cited by document and category; Phase C checks each rule against them. `_Verify:_` names
    tools any team can use, replacing `_Enforced by:_`.
  - **Neutral core:** `standards/` no longer names MarketInk, blmg-crm, the Quality Gate or its
    CI scripts (a test enforces this). Rule ids are unchanged.
  - **New `overlays/marketink/`**, turned on with `standards.overlays: [marketink]`. It holds
    MarketInk's enforcement notes, printed under each core rule as `_MarketInk:_ …` (Quality Gate
    checks, blmg-crm CI scripts, the AI-draft policy), and its own rules: SUPA-15, SUPA-16
    (shared Supabase project), NEXT-04 (React Hook Form), NEXT-08 (Tailwind `dark:`), TS-07
    (shared formatter). SUPA-14 stays in the core, reworded as a general data-loss rule.
  - With the overlay, a MarketInk repo sees the same 71 rules and all their enforcement
    references as before. Without it, a repo sees 66 neutral rules.
  - `show-standards` prints rule, Why, Level, Verify and overlay notes by default; `--full`
    adds Applies-to and Source. Output is about 45% longer than before (a Next.js + TS +
    Supabase repo at production: 16.7k → 24.4k characters).
  - `mi-config` validates `standards.overlays` and warns when a repo uses the MarketInk Quality
    Gate without the `marketink` overlay, or waives an overlay rule without the overlay. The
    template config turns the overlay on. **Upgrading a MarketInk repo: add
    `overlays: [marketink]` under `standards:`.**

### Added
- **v2 Phase A: levels and waivers.**
  - `.ai/config.yaml` → `standards.level: mvp | production`. Every rule now has a
    `_Level:_` tag: 52 mvp, 19 production. At `mvp`, `show-standards` hides production rules
    (a Next.js + Supabase repo loads 46 of 64 rules, about 29% less text). Unset means
    `production`, so existing repos behave as before; `mi-config` warns.
  - `standards.waivers`: skip one rule with `rule`, `reason` and `until` (YYYY-MM-DD).
    `mi-config` checks the rule exists, the reason is written, the date is real, and fails once
    it has passed; it warns when a waiver has no effect. Waived rules are printed marked, so
    reviewers don't report them; expired ones are flagged in the session context.
  - Skill `readiness`: in an `mvp` repo, lists each production-only rule as met, missing or
    unknown with evidence, plus waivers to revisit. `show-standards --production-only` and
    `--level` support it.
  - `new-feature` adapts to the level (mvp: main-path tests, no rollout plan; production: failure
    paths, observability, rollout, rollback). Both reviewers report only rules that apply at the
    repo's level and skip waived ones. SessionStart names the level and waivers.
  - New rules from splits: **SEC-G14** (mvp) per-user limits on endpoints that spend money,
    split from SEC-G06 (now production: rate-limit every endpoint); **TEST-G09** (production)
    failure-path tests, split from TEST-G01 (now mvp: main-path tests).
  - Config reader supports lists of mappings (`- rule: …` with keys under it), still checked for
    identical output with the `yaml` package. Shared standards reader `hooks/lib/standards.mjs`.
  - Template config sets `level: production` and shows a commented waiver.
- Phase 1 standards (69 rules), each naming its enforcement: global `security`, `testing`,
  `architecture`, `conventions`; stacks `supabase`, `nextjs`, `typescript` (now `active`).
  `nodejs` and `python` remain `draft`.
- Test: rule ids are unique, and every rule in an active standard has an `_Enforced by:_` line.
- `docs/pilots/blmg-crm-phase-1.md`: enforcement audit, standards coverage, first Quality Gate
  run, gaps and rollout for the pilot.
- Phase 2 plugin (~560 always-on tokens per `claude plugin details`):
  - Skills: `standards` (loads only the needed areas and profiles), `new-feature`,
    `db-migration`, `pre-pr` (runs the Quality Gate, reports to a temp folder).
  - Agents: `security-reviewer`, `architecture-reviewer` (read-only, evidence-quoted findings).
  - Hooks: SessionStart context and version-mismatch warning; deny `.env*` edits; ask before
    editing committed migrations; deny `supabase db push` / `db reset --linked`; ask before
    `migration repair`; fix-until-clean Stop check.
- `.ai/config.yaml` optional `claude.stop_check` (`command`, `max_attempts`, `timeout_sec`),
  validated by `mi-config` and the schema.
- Zero-dependency config reader for hooks (`hooks/lib/config.mjs`), tested for identical output
  with the `yaml` package.

- Phase 3 decisions: `mi-decisions` CLI (`search`, `show`, `list`, `for-path`, `validate`, `new`,
  `supersede`, `migrate`), zero-dependency. Reads legacy ADR headers as-is, plus frontmatter ADRs.
  Search measured on blmg-crm: top-1 84%, top-3 100% (37 questions; regression test).
- Skill `decision-check`. `new-feature` and `architecture-reviewer` now use `mi-decisions`;
  the session context points to it.
- ADR template: `deprecated` status and `status_note` field.

- Phase 4 knowledge graph: `mi-graph` CLI (`index`, `status`, `impact`, `callers`, `callees`,
  `deps`, `tests-for`, `tables`, `routes`). Parse-only TypeScript extraction using the repo's own
  `typescript`; incremental per-file refresh; JSON index in a self-ignoring cache folder. Handles
  barrels, aliased re-exports, namespace imports, JSX, `@/` paths, `next/dynamic` and block-scoped
  `await import()`. Supabase `.from()/.rpc()` with exact verbs; tables from migrations; Next.js routes.
- `tools/mi-graph/eval-accuracy.mjs`: compares `callers` with the TypeScript language service.
  blmg-crm: 100% precision/recall on 150 never-used random symbols.
- Skill `impact`. `new-feature` and both reviewer agents use the graph when it's enabled;
  the session context mentions it only in repos that turn it on.
- `mi-graph impact` also lists decisions on the code a change reaches (routes and calling files),
  e.g. an `app/api/**` rule when a `lib/` file changes. JSON field `reachedDecisions`.
- `mi-config` accepts a cache folder that ignores itself.
- **Local setup without GitHub:** README rewritten as a step-by-step guide. Clone this repo
  and `quality-gate` side by side, then `claude plugin marketplace add <clone>` and
  `claude plugin install marketink@marketink-platform`. The plugin is read live from the clone,
  so `git pull` updates it. Sandbox walkthrough in `docs/daily-workflow.md`.
- `pre-pr` finds a `quality-gate` clone next to this repo without `MARKETINK_QUALITY_GATE`.
- `mi-config` uses the zero-dependency config reader, so no `npm install` is needed to use any
  tool; `yaml` is now a dev dependency. A test fails if runtime code imports an npm package.
- Config reader accepts an empty `{}` section.
- Hooks ignore a UTF-8 BOM on their input (Windows PowerShell 5.1 adds one when piping).
- README: add `docs/decisions/.gitkeep`; say the "no workflow" warning is expected locally.
- `docs/daily-workflow.md`: team guide for daily use, which repos fit, and per-repo changes.
- Dev dependency `typescript@5.9.3` (tests only; the plugin borrows each repo's own copy).

### Changed
- **The repo root is now the plugin root** (`.claude-plugin/plugin.json`, marketplace source
  `"./"`), so skills read `standards/` directly. The `plugin/` folder is gone; its README moved to
  `docs/plugin.md`.

### Fixed
- **Fix-until-clean no longer nags after giving up.** After `max_attempts` (or a timeout), the
  Stop check used to re-run and block Claude twice on *every* later turn, even turns that only
  answered a question. It now stays quiet until Claude edits a file again.
- **Shell guard covers the PowerShell tool**, not only Bash, so `supabase db push` run from
  PowerShell on Windows is blocked too.
- **Shell commands can't change `.env` files** (SEC-G02): redirects, `tee`, `sed -i`, `cp`/`mv`/`rm`,
  `Set-Content`/`Add-Content`/`Out-File`/`Remove-Item`/`Copy-Item` and `[IO.File]::Write*` are denied;
  reading and templates (`.env.example`) are allowed. Previously only the edit tools were guarded.
- Shell guard checks each piece of a compound command on its own, so
  `supabase db push && echo --local` is no longer let through.
- Stop hook time limit raised to 960 s, above the 900 s maximum `stop_check.timeout_sec`, so a
  long check reports its timeout instead of being cut off silently.

## [0.1.0] — 2026-11-26

### Added
- Central repository structure: `standards/`, `plugin/`, `.claude-plugin/`, `decisions/`, `schemas/`, `templates/`, `tools/`, `tests/`, `docs/`.
- Ownership, contribution, versioning and release rules (`CONTRIBUTING.md`, `.github/CODEOWNERS`).
- JSON Schema for application repos' `.ai/config.yaml` (`schemas/repo-config.schema.json`).
- `mi-config` validator (`tools/mi-config/validate.mjs`) with tests.
- Application-repo templates: `.ai/config.yaml`, `.quality-gate.json`, Quality Gate workflow caller, `.claude/settings.json` plugin pin, `CLAUDE.md`, `CODEOWNERS`.
- `marketink` plugin and private marketplace manifests (no skills yet — Phase 2).
- Decision record (ADR) template with frontmatter (used from Phase 3).
- Draft stack profiles: `nextjs`, `typescript`, `supabase`, `nodejs`, `python` (content arrives in Phase 1).
