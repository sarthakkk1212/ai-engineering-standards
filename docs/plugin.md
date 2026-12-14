# The `marketink` Claude Code plugin

This repository **is** the plugin: `.claude-plugin/plugin.json` sits at the repo root, next to the
marketplace manifest. Its version always equals [`VERSION`](../VERSION).

Measured with `claude plugin details`: about **560 tokens added to every session**. Each skill or
agent costs about 600–940 tokens, only when it's used.

## What's in it

| Component | Name | What it does |
|---|---|---|
| Skill | `marketink:standards` | Prints only the standards a task needs (`--area`, `--profile`, `--list`), at the repo's `standards.level`, with waived rules marked and the repo's overlays (`standards.overlays`) applied. `--full` adds each rule's source |
| Skill | `marketink:readiness` | In an `mvp` repo: what `production` still needs, each production-only rule met / missing / unknown with evidence, plus expiring waivers |
| Skill | `marketink:new-feature` | Plan (ADRs, standards, impact, questions) → Implement → Check → Review |
| Skill | `marketink:db-migration` | Supabase change checklist: new migration, RLS, grants, local reset, role tests |
| Skill | `marketink:pre-pr` | Runs the Quality Gate (free checks first; asks before the AI review) and drafts the PR body |
| Agent | `marketink:security-reviewer` | Read-only review against SEC and SUPA rules, with quoted evidence |
| Agent | `marketink:architecture-reviewer` | Read-only review against accepted ADRs and ARCH/CONV rules |
| Hook | SessionStart | Adds ~4 lines: platform version, level, profiles, ADR path, which skills to use, active waivers. Warns on a version mismatch or an expired waiver |
| Hook | PreToolUse (files) | **Denies** edits to `.env*` (templates allowed). **Asks** before editing a committed migration |
| Hook | PreToolUse (Bash, PowerShell) | **Denies** `supabase db push` (unless `--local`/`--dry-run`) and `db reset --linked/--db-url`. **Asks** before `migration repair`. **Denies** shell commands that write, copy, move or delete a real `.env*` file (reading is allowed). Each piece of a compound command (`&&`, `;`, `\|`) is checked on its own |
| Hook | PostToolUse + Stop | Fix-until-clean: if `.ai/config.yaml` sets `claude.stop_check` and Claude changed files, runs the check and sends failures back to Claude, up to `max_attempts` times. After that (or if the check times out) it stays quiet until Claude edits a file again |

Hooks are guardrails, not enforcement. They don't apply to work done outside Claude Code. CI and
branch protection remain the enforcement boundary.

**Known limitation:** the shell guard matches command text, so it also blocks a harmless command
that merely contains `supabase db push` (e.g. inside `echo`). This errs on the safe side. It is not
a shell parser either: a `.env` write hidden inside a script (`node -e "fs.writeFileSync('.env')"`)
is not caught. CI and review remain the real boundary.

## Use it locally (development, no marketplace needed)

```bash
# From any platform repo, e.g. blmg-crm:
claude --plugin-dir E:/MarketInk/ai-engineering-standards

# Inventory and token cost:
claude --plugin-dir E:/MarketInk/ai-engineering-standards plugin details marketink
```

For `marketink:pre-pr`, tell it where the Quality Gate lives (once, in your shell profile):

```powershell
$env:MARKETINK_QUALITY_GATE = "E:\MarketInk\Quality_Gate\quality-gate"   # PowerShell
```

Without it, the script looks for a sibling `Quality_Gate/quality-gate` or `quality-gate` folder.

## Install it from the marketplace (after the GitHub step)

The repo's `.claude/settings.json` (from `templates/repo/`) registers the marketplace and enables
the plugin. **Enabling doesn't install it.** Each developer runs, once per machine:

```
claude plugin install marketink@marketink-platform --scope project
```

or, inside a session:

```
/plugin install marketink --marketplace Market-Ink/ai-engineering-standards
```

Developers need read access to the private repo.

## Turn on fix-until-clean for a repo

Add this to `.ai/config.yaml`, and pick a check that finishes in under a minute:

```yaml
claude:
  stop_check:
    command: pnpm run lint
    max_attempts: 2
    timeout_sec: 300
```

It runs only after a turn in which Claude edited files. A timeout or a command that can't start
never blocks; the developer just gets a notice.

## Test it

```bash
npm test                     # unit + black-box hook tests (hooks run as child processes with JSON stdin)
claude plugin validate .     # manifests, skills, agents, hooks
```

Live smoke tests used during Phase 2 (cheap model, scratch folder):

```bash
claude -p --model haiku --plugin-dir <this repo> --allowedTools "Skill" "Bash(node:*)" \
  "Quote the MarketInk platform line from your context, then run the standards skill with --list"
```
