# Decision records

- **Organisation-wide** decisions (`scope: organization`) live in [`org/`](org/).
- **Repository** decisions (`scope: repository`) live in each application repo's
  ADR folder, listed in its `.ai/config.yaml` → `decisions.paths`
  (blmg-crm: `docs/02-architecture/decisions`).

All ADRs use [`TEMPLATE.md`](TEMPLATE.md): YAML frontmatter for tools, plus a
`## Decision` section that the Quality Gate sends to its AI review as
authoritative context.

Rules:
- Never edit the meaning of an accepted ADR. Write a new one and mark the old
  one `superseded` with `superseded_by`.
- Promoting a repo ADR to `org/` is a PR here, approved by CODEOWNERS.
- Search, validation and scaffolding (`mi-decisions`) arrive in Phase 3.
