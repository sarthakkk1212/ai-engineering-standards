// The shared standards reader: rule parsing, levels, waivers and rendering.
// Uses a small fixture file, so these tests don't depend on how real rules are tagged.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseStandardFile,
  renderFile,
  appliesAt,
  repoLevel,
  waiverStatus,
  isIsoDate,
  collectNotes,
} from "../hooks/lib/standards.mjs";

const FIXTURE = `---
status: active
---
# Sample

Intro line.

## Always

- **AAA-01** First rule, mvp.
  _Level:_ mvp · _Enforced by:_ \`review-only\`
- **AAA-02** Second rule, production,
  spanning two lines.
  _Level:_ production · _Enforced by:_ \`review-only\`
- **AAA-03** Untagged rule counts as mvp.
  _Enforced by:_ \`review-only\`

## Scale

Only production rules in this section.

- **AAA-04** Production only.
  _Level:_ production · _Enforced by:_ \`review-only\`

## Checklist

- Not a rule: a plain bullet.
`;

const file = parseStandardFile(FIXTURE);

test("parse: rules with ids, levels and continuation lines; untagged means mvp", () => {
  const rules = file.parts.filter((p) => p.kind === "rule");
  assert.deepEqual(rules.map((r) => [r.id, r.level]), [
    ["AAA-01", "mvp"],
    ["AAA-02", "production"],
    ["AAA-03", "mvp"],
    ["AAA-04", "production"],
  ]);
  assert.match(rules[1].text, /spanning two lines/);
  assert.equal(file.meta.status, "active");
});

test("levels: mvp rules apply everywhere, production rules only at production", () => {
  assert.equal(appliesAt("mvp", "mvp"), true);
  assert.equal(appliesAt("production", "mvp"), false);
  assert.equal(appliesAt("production", "production"), true);
  assert.equal(repoLevel({ standards: { level: "mvp" } }), "mvp");
  assert.equal(repoLevel({}), "production", "unset defaults to production");
  assert.equal(repoLevel({ standards: { level: "nope" } }), "production");
});

test("render at mvp hides production rules and drops sections left empty", () => {
  const r = renderFile(file, { level: "mvp" });
  assert.equal(r.shown, 2);
  assert.equal(r.total, 4);
  assert.match(r.text, /AAA-01/);
  assert.match(r.text, /AAA-03/);
  assert.doesNotMatch(r.text, /AAA-02|AAA-04|spanning/);
  assert.doesNotMatch(r.text, /## Scale|Only production rules/, "empty section and its intro dropped");
  assert.match(r.text, /## Checklist\n\n- Not a rule/, "sections without rules are kept");
  assert.match(r.text, /^# Sample\n\nIntro line\./);
});

test("render at production shows everything; --production-only shows only what production adds", () => {
  assert.equal(renderFile(file, { level: "production" }).shown, 4);
  const p = renderFile(file, { productionOnly: true });
  assert.equal(p.shown, 2);
  assert.match(p.text, /AAA-02/);
  assert.match(p.text, /## Scale/);
  assert.doesNotMatch(p.text, /AAA-01|AAA-03/);
});

test("waivers: active ones are marked in the output, expired ones are separated", () => {
  const config = {
    standards: {
      waivers: [
        { rule: "AAA-01", reason: "not needed yet", until: "2027-03-01" },
        { rule: "AAA-03", reason: "old waiver", until: "2027-01-01" },
        { rule: "AAA-04", reason: "bad date", until: "soon" },
      ],
    },
  };
  const { active, expired } = waiverStatus(config, "2027-02-01");
  assert.deepEqual([...active.keys()], ["AAA-01"]);
  assert.deepEqual(expired.map((w) => w.rule), ["AAA-03"]);
  const text = renderFile(file, { level: "mvp", waivers: active }).text;
  assert.match(text, /AAA-01[\s\S]*Waived in this repo until 2027-03-01:\*\* not needed yet/);
  assert.doesNotMatch(text, /AAA-03[\s\S]*Waived/);
});

test("parse: v2 fields are read from the why and meta lines", () => {
  const f = parseStandardFile(
    "- **BBB-01** Do the thing.  \n  _Why:_ it breaks otherwise.  \n" +
      "  _Level:_ production · _Applies to:_ handlers, jobs · _Source:_ OWASP Top 10:2025 A01, CWE-862 · _Verify:_ tests per role · review\n",
  );
  assert.deepEqual(f.parts[0].fields, {
    why: "it breaks otherwise.",
    level: "production",
    appliesTo: "handlers, jobs",
    source: "OWASP Top 10:2025 A01, CWE-862",
    verify: "tests per role · review",
  });
});

test("overlay notes: printed under their rule; note sections themselves are not printed", () => {
  const overlay = parseStandardFile("---\noverlay: acme\n---\n# Acme\n\n## Notes on core rules\n\n- AAA-01 → `ci:check-a`\n- AAA-04 → stricter policy\n");
  assert.deepEqual(overlay.parts.filter((p) => p.kind === "note").map((n) => n.id), ["AAA-01", "AAA-04"]);
  const notes = collectNotes([{ ...overlay, label: "Acme" }]);
  const mvp = renderFile(file, { level: "mvp", notes }).text;
  assert.match(mvp, /AAA-01[^\n]*\n[^\n]*\n  _Acme:_ `ci:check-a`/);
  assert.doesNotMatch(mvp, /stricter policy/, "notes for hidden rules are hidden too");
  assert.match(renderFile(file, { level: "production", notes }).text, /AAA-04[\s\S]*_Acme:_ stricter policy/);
  assert.equal(renderFile({ ...overlay }, {}).text.includes("→"), false);
});

test("isIsoDate accepts only real calendar dates", () => {
  assert.equal(isIsoDate("2027-06-30"), true);
  assert.equal(isIsoDate("2028-02-29"), true);
  assert.equal(isIsoDate("2027-02-29"), false);
  assert.equal(isIsoDate("2027-6-30"), false);
  assert.equal(isIsoDate(20270630), false);
});
