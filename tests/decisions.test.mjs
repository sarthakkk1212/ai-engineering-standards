import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  parseAdr, loadDecisions, search, forPaths, validate, createAdr, supersede, migrateText, findAdr, tokens,
} from "../tools/mi-decisions/lib.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(ROOT, "tools", "mi-decisions", "cli.mjs");
const BLMG = path.join(ROOT, "..", "CRM", "blmg-crm");
const BLMG_ADRS = path.join(BLMG, "docs", "02-architecture", "decisions");

const LEGACY_DASH = `# ADR-0001: Supabase CLI Migrations are Source of Truth

- Date: 2025-02-03
- Status: Accepted
- Deciders: Tom (owner), Tech Lead
- Context: \`AGENT_RULES.md\`

## Decision
- All schema changes are SQL migrations in \`supabase/migrations/\`.

## Rationale
Reproducible.
`;
const LEGACY_BOLD = `# ADR-0006: Location-Based Data Visibility Model

**Status:** Accepted
**Date:** 2026-02-03
**Deciders:** Product Owner, Tech Lead

---

## Decision

**Location is for routing, NOT access control.** See lib/auth/location.ts.

## Consequences
None.
`;
const LEGACY_WRAPPED = `# ADR-0016: Webhook Processing Guarantees

- Date: 2026-02-04
- Status: Accepted — **superseded in part by
  ADR-0028** (background processing)
- Deciders: Team

## Decision
- Webhooks processed synchronously.
`;

function repo(adrs = {}, extraConfig = "") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mi-dec-"));
  fs.mkdirSync(path.join(dir, ".ai"));
  fs.writeFileSync(
    path.join(dir, ".ai", "config.yaml"),
    `decisions:\n  organization_scope: false\n  paths: [docs/decisions]\n${extraConfig}`,
  );
  const d = path.join(dir, "docs", "decisions");
  fs.mkdirSync(d, { recursive: true });
  for (const [name, text] of Object.entries(adrs)) fs.writeFileSync(path.join(d, name), text);
  return dir;
}

// ------------------------------------------------------------------ parsing ---
test("parses both legacy header styles", () => {
  const a = parseAdr(LEGACY_DASH);
  assert.equal(a.format, "legacy");
  assert.equal(a.id, "ADR-0001");
  assert.equal(a.title, "Supabase CLI Migrations are Source of Truth");
  assert.equal(a.status, "accepted");
  assert.equal(a.date, "2025-02-03");
  assert.deepEqual(a.deciders, ["Tom (owner)", "Tech Lead"]);
  assert.match(a.decision, /SQL migrations/);

  const b = parseAdr(LEGACY_BOLD);
  assert.equal(b.status, "accepted");
  assert.equal(b.date, "2026-02-03");
  assert.match(b.decision, /routing, NOT access control/);
  assert.doesNotMatch(b.decision, /Consequences/, "Decision section stops at the next ## heading");
});

test("wrapped status lines and partial supersession are understood", () => {
  const a = parseAdr(LEGACY_WRAPPED);
  assert.equal(a.status, "accepted");
  assert.match(a.statusNote, /superseded in part by ADR-0028/);
  assert.deepEqual(a.supersededBy, ["ADR-0028"]);
});

test("frontmatter ADRs (the template) parse", () => {
  const text = fs.readFileSync(path.join(ROOT, "decisions", "TEMPLATE.md"), "utf8");
  const a = parseAdr(text);
  assert.equal(a.format, "frontmatter");
  assert.equal(a.status, "proposed");
  assert.equal(a.category, "architecture");
  assert.deepEqual(a.errors, []);
});

test("--- horizontal rules are not mistaken for frontmatter", () => {
  assert.equal(parseAdr(LEGACY_BOLD).format, "legacy");
});

test("tokens: light stemming joins word forms", () => {
  assert.deepEqual(tokens("archive archived archives archiving"), ["archiv", "archiv", "archiv", "archiv"]);
});

// ------------------------------------------------------------ load + search ---
test("duplicate ids get file-name keys; unique ids keep the id", () => {
  const dir = repo({
    "ADR-0001-cli.md": LEGACY_DASH,
    "ADR-0016-design-system.md": LEGACY_DASH.replace("ADR-0001: Supabase CLI Migrations are Source of Truth", "ADR-0016: Design System"),
    "ADR-0016-webhooks.md": LEGACY_WRAPPED,
    "README.md": "# not an ADR",
  });
  const { adrs } = loadDecisions(dir);
  assert.deepEqual(adrs.map((a) => a.key).sort(), ["ADR-0001", "ADR-0016-design-system", "ADR-0016-webhooks"]);
  assert.equal(findAdr(adrs, "ADR-0016").length, 2);
  const v = validate(adrs);
  assert.deepEqual(v.errors, []);
  assert.ok(v.warnings.some((w) => /ADR-0016 is used by 2 files/.test(w)));
});

test("search ranks the matching decision first and down-weights superseded ones", () => {
  const dir = repo({
    "ADR-0001-cli.md": LEGACY_DASH,
    "ADR-0006-location.md": LEGACY_BOLD,
    "ADR-0007-old-location.md": LEGACY_BOLD.replace("ADR-0006", "ADR-0007").replace("**Status:** Accepted", "**Status:** Superseded by ADR-0006"),
  });
  const { adrs } = loadDecisions(dir);
  const hits = search(adrs, "is location used for access control?");
  assert.equal(hits[0].adr.key, "ADR-0006");
  assert.equal(hits[1].adr.key, "ADR-0007");
  assert.ok(hits[1].score < hits[0].score);
  assert.equal(search(adrs, "kubernetes helm charts").length, 0);
  assert.equal(search(adrs, "ADR-0001")[0].adr.key, "ADR-0001", "an id in the query finds that ADR");
});

test("for-path matches applies_to globs and ADRs that name the file", () => {
  const fm = `---\nid: ADR-0002\ntitle: Migrations\ncategory: architecture\nscope: repository\nstatus: accepted\ndate: 2026-01-01\napplies_to: ["supabase/migrations/**"]\n---\n# ADR-0002: Migrations\n\n## Decision\nx\n`;
  const dir = repo({ "ADR-0002-m.md": fm, "ADR-0006-location.md": LEGACY_BOLD });
  const { adrs, repoRoot } = loadDecisions(dir);
  const hits = forPaths(adrs, ["supabase/migrations/20260101_x.sql", "lib/auth/location.ts"], repoRoot);
  assert.deepEqual(hits.map((h) => h.adr.key).sort(), ["ADR-0002", "ADR-0006"]);
});

// ------------------------------------------------------------------ validate ---
test("validate: frontmatter mistakes are errors, legacy gaps are warnings", () => {
  const bad = `---\nid: ADR-0003\ntitle: Bad\ncategory: vibes\nscope: repository\nstatus: maybe\ndate: 2026-01-01\nsupersedes: ADR-0001\n---\n# ADR-0003: Bad\n`;
  const dir = repo({ "ADR-0001-cli.md": LEGACY_DASH, "ADR-0003-bad.md": bad, "ADR-0004-nodecision.md": "# ADR-0004: X\n\n- Status: Accepted\n- Date: 2026-01-01\n" });
  const { adrs } = loadDecisions(dir);
  const v = validate(adrs);
  assert.ok(v.errors.some((e) => /status "maybe"/.test(e)));
  assert.ok(v.errors.some((e) => /category "vibes"/.test(e)));
  assert.ok(v.errors.some((e) => /no "## Decision"/.test(e) && /ADR-0003/.test(e)));
  assert.ok(v.errors.some((e) => /supersedes ADR-0001, but ADR-0001 is still "accepted"/.test(e)));
  assert.ok(v.warnings.some((w) => /ADR-0004: no "## Decision"/.test(w)));
  assert.ok(validate(adrs, { strict: true }).errors.some((e) => /ADR-0004: no "## Decision"/.test(e)), "--strict upgrades warnings");
});

// ------------------------------------------------------ new / supersede ---
test("new: next number, template filled, valid frontmatter", () => {
  const dir = repo({ "ADR-0001-cli.md": LEGACY_DASH, "ADR-0016-webhooks.md": LEGACY_WRAPPED });
  const file = createAdr(dir, { title: "Use pgmq for: background jobs", category: "technology" });
  assert.match(path.basename(file), /^ADR-0017-use-pgmq-for-background-jobs\.md$/);
  const a = parseAdr(fs.readFileSync(file, "utf8"), file);
  assert.equal(a.id, "ADR-0017");
  assert.equal(a.title, "Use pgmq for: background jobs");
  assert.equal(a.status, "proposed");
  assert.equal(a.category, "technology");
  assert.deepEqual(a.errors, []);
  assert.throws(() => createAdr(dir, { title: "x", category: "nope" }), /category/);
});

test("supersede updates a frontmatter pair and a legacy old record", () => {
  const dir = repo({ "ADR-0001-cli.md": LEGACY_DASH });
  createAdr(dir, { title: "New migration flow" }); // ADR-0002
  let { adrs } = loadDecisions(dir);
  supersede(findAdr(adrs, "ADR-0001")[0], findAdr(adrs, "ADR-0002")[0]);
  ({ adrs } = loadDecisions(dir));
  const old = findAdr(adrs, "ADR-0001")[0];
  assert.equal(old.status, "superseded");
  assert.deepEqual(old.supersededBy, ["ADR-0002"]);
  assert.deepEqual(findAdr(adrs, "ADR-0002")[0].supersedes, ["ADR-0001"]);
  assert.deepEqual(validate(adrs).errors, []);

  createAdr(dir, { title: "Newer flow" }); // ADR-0003
  ({ adrs } = loadDecisions(dir));
  supersede(findAdr(adrs, "ADR-0002")[0], findAdr(adrs, "ADR-0003")[0]);
  ({ adrs } = loadDecisions(dir));
  assert.equal(findAdr(adrs, "ADR-0002")[0].status, "superseded");
  assert.deepEqual(findAdr(adrs, "ADR-0002")[0].supersededBy, ["ADR-0003"]);
});

// ------------------------------------------------------------------ migrate ---
test("migrate keeps id, title, status, date and Decision; drops wrapped status lines", () => {
  for (const legacy of [LEGACY_DASH, LEGACY_BOLD, LEGACY_WRAPPED]) {
    const before = parseAdr(legacy);
    const after = parseAdr(migrateText(legacy));
    assert.equal(after.format, "frontmatter");
    for (const k of ["id", "title", "status", "date", "decision"]) assert.equal(after[k], before[k], k);
    assert.deepEqual(after.supersededBy, before.supersededBy);
    assert.deepEqual(after.errors, []);
  }
  const migrated = migrateText(LEGACY_WRAPPED);
  assert.doesNotMatch(migrated, /^\s+ADR-0028\*\* \(background/m, "continuation line removed");
  assert.equal(migrateText(migrateText(LEGACY_DASH)), null, "already migrated → nothing to do");
});

test("migrate is lossless on every real blmg-crm ADR (temp copy)", (t) => {
  if (!fs.existsSync(BLMG_ADRS)) return t.skip("blmg-crm not checked out next to this repo");
  for (const f of fs.readdirSync(BLMG_ADRS).filter((x) => /^ADR-\d{4}.*\.md$/.test(x))) {
    const text = fs.readFileSync(path.join(BLMG_ADRS, f), "utf8");
    const before = parseAdr(text);
    const after = parseAdr(migrateText(text));
    for (const k of ["id", "title", "status", "decision"]) assert.equal(after[k], before[k], `${f} ${k}`);
    assert.deepEqual(after.errors, [], f);
  }
});

// ------------------------------------------------------------ retrieval eval ---
test("retrieval on blmg-crm: top-3 ≥ 95%, top-1 ≥ 75% (regression floor)", (t) => {
  if (!fs.existsSync(BLMG_ADRS)) return t.skip("blmg-crm not checked out next to this repo");
  const set = JSON.parse(fs.readFileSync(path.join(ROOT, "tests", "fixtures", "decision-questions.blmg-crm.json"), "utf8"));
  const { adrs } = loadDecisions(BLMG, { scope: "repo" });
  let top1 = 0;
  let top3 = 0;
  for (const { q, expect } of set.questions) {
    const rank = search(adrs, q, { limit: 3 }).map((h) => h.adr.key).indexOf(expect);
    if (rank === 0) top1++;
    if (rank >= 0) top3++;
  }
  const n = set.questions.length;
  t.diagnostic(`top1 ${top1}/${n}, top3 ${top3}/${n}`);
  assert.ok(top3 / n >= 0.95, `top3 ${top3}/${n}`);
  assert.ok(top1 / n >= 0.75, `top1 ${top1}/${n}`);
});

// ---------------------------------------------------------------------- CLI ---
test("CLI: search, validate exit codes, show, new", () => {
  const dir = repo({ "ADR-0001-cli.md": LEGACY_DASH, "ADR-0006-location.md": LEGACY_BOLD });
  const run = (...a) => spawnSync(process.execPath, [CLI, ...a], { cwd: dir, encoding: "utf8" });
  const s = run("search", "who can see leads by location");
  assert.equal(s.status, 0);
  assert.match(s.stdout, /^ADR-0006 \[accepted\]/m);
  assert.equal(JSON.parse(run("search", "location", "--json").stdout)[0].id, "ADR-0006");
  assert.equal(run("validate").status, 0);
  assert.equal(run("show", "ADR-0006").status, 0);
  assert.equal(run("show", "ADR-9999").status, 1);
  assert.equal(run("new", "--title", "Queue choice").status, 0);
  assert.ok(fs.existsSync(path.join(dir, "docs", "decisions", "ADR-0007-queue-choice.md")));
  fs.writeFileSync(path.join(dir, "docs", "decisions", "ADR-0008-broken.md"), "---\nid: ADR-0008\nstatus: nope\n---\n# ADR-0008: Broken\n");
  assert.equal(run("validate").status, 1);
  assert.equal(run("bogus").status, 2);
});
