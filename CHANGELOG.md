# Changelog

All notable changes to the MarketInk AI Engineering Standards platform.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) · Versioning: SemVer (see `CONTRIBUTING.md`).

## [Unreleased]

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
