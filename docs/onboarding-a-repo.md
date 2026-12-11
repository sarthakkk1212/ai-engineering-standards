# Onboarding an application repo

**Local use (current setup):** follow [README §2](../README.md#2-add-a-repo-to-the-platform-once-per-repo).
It skips CI and GitHub. This page also covers the later steps for when the team turns on CI
(the workflow, `.claude/settings.json`, CODEOWNERS, branch protection).

Until `mi-onboard` exists (Phase 6), do this by hand. It takes about 30 minutes.

1. **Copy templates** from [`templates/repo/`](../templates/repo/) into the repo:
   - `.ai/config.yaml`: set `standards.level` (`mvp` or `production`), `standards.profiles` and
     `decisions.paths` (the repo's ADR folder).
   - `.quality-gate.json`: put the ADR folder in `review.context_files`
     (e.g. `"docs/02-architecture/decisions/*.md"`), and add checks the repo's CI
     already runs (e.g. `eslint`, `tsc`) to `disabled_checks`.
   - `.github/workflows/quality-gate.yml`: as-is. Keep the job id `quality-gate`.
   - `.claude/settings.json`: **merge** the two keys into the existing file; don't overwrite it.
   - `CODEOWNERS` → `.github/CODEOWNERS`, with real teams.
   - Append `gitignore-additions.txt` to `.gitignore`.
2. **Shrink `CLAUDE.md`** to repo-specific facts, using the template as the shape.
   Generic rules move to `standards/` here (Phase 1). **Do this only after every developer has
   the plugin installed.** Until then, the long `CLAUDE.md` is their only copy of the rules.
3. **Install the plugin** (each developer, once): from a local clone, see
   [README §1.3](../README.md#13-install-the-plugin-into-claude-code). After publishing, the repo's
   `.claude/settings.json` lets `claude plugin install marketink@marketink-platform --scope project` work.
4. **Validate:**
   ```bash
   node <path-to>/ai-engineering-standards/tools/mi-config/validate.mjs <repo>
   ```
   It must report `VALID`. Read every warning.
5. **Open a PR.** The Quality Gate comment should appear. Start with
   `gate.fail_on: "none"`.
6. **GitHub settings** (an org admin does this): protect `main` and `dev`, mark
   the CI jobs and `quality-gate / quality-gate` as required, and require 1 approval.

## blmg-crm notes (pilot)

| Setting | Value |
|---|---|
| `standards.level` | `production` (live product) |
| `standards.profiles` | `nextjs`, `typescript`, `supabase` |
| `decisions.paths` | `docs/02-architecture/decisions` |
| `review.context_files` | `["CLAUDE.md", "AGENT_RULES.md", "docs/02-architecture/decisions/*.md"]` |
| `disabled_checks` | `["eslint", "tsc"]` (its `ci.yml` already runs them) |
| Existing `.claude/settings.json` | Has `attribution`. Keep it and add the marketplace keys |
