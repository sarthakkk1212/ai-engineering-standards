# Phase 0: remaining manual steps

The structure, rules and validator are in place locally. These steps change
GitHub or other repos, so a person with org access does them.

- [ ] **Decide owners** (open decision #2). Create GitHub teams
      `ai-platform-owners` (2+ people) and `tech-leads`, or edit `.github/CODEOWNERS`.
- [ ] **Create `Market-Ink/ai-engineering-standards`** (private) and push this
      repo. Set branch protection on `main`: PR required, CI `test` required,
      CODEOWNERS review required.
- [ ] **Tag `v0.1.0`** on the merge commit and push the tag.
- [ ] **QG-1:** Transfer `sarthakkk1212/quality-gate` to `Market-Ink/quality-gate`;
      update the `tool-repo` default in its reusable workflow and the README examples.
- [ ] **QG-2:** Confirm the `v2` tag exists on the remote (`git ls-remote --tags origin`);
      add an immutable `v2.0.0` tag too.
- [ ] **QG-3:** Pin `@anthropic-ai/sdk` to an exact version in `quality-gate/package.json`
      and in the workflow's `npm install` step.
- [ ] **Org secrets:** `ANTHROPIC_API_KEY` (and `QUALITY_GATE_TOKEN` if the
      tool repo is private).

## Exit check (Phase 0 done when all pass)

- [ ] `npm test` passes here, and CI is green on GitHub.
- [ ] `claude plugin validate .` passes.
- [ ] `blmg-crm` has `.ai/config.yaml` pinned to `0.1.0`, and `mi-config` reports
      it `VALID`. (A local trial is fine; the real PR is Phase 1.)
- [ ] `git ls-remote --tags` shows `v0.1.0` here and `v2` on the Quality Gate.
