import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { validateRepo, InputError } from "../tools/mi-config/validate.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLI = path.join(ROOT, "tools", "mi-config", "validate.mjs");

const VALID_CONFIG = `platform:
  name: marketink-ai-engineering
  version: "0.1.0"
standards:
  level: mvp
  profiles: [nextjs, typescript, supabase]
  overlays: [marketink]
decisions:
  paths: [docs/02-architecture/decisions]
knowledge_graph:
  enabled: true
  index_path: .ai/graph-cache
quality_gate:
  provider: marketink-quality-gate
  required: true
`;
const QG_JSON = JSON.stringify({
  extends: "marketink",
  review: { context_files: ["CLAUDE.md", "docs/02-architecture/decisions/*.md"] },
});
const WORKFLOW = "jobs:\n  quality-gate:\n    uses: Market-Ink/quality-gate/.github/workflows/quality-gate.yml@v2\n";

/** Build a throwaway repo. `files` maps relative path → content (null = omit). */
function makeRepo(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mi-config-"));
  const defaults = {
    ".ai/config.yaml": VALID_CONFIG,
    ".quality-gate.json": QG_JSON,
    ".github/workflows/quality-gate.yml": WORKFLOW,
    ".gitignore": "node_modules/\n.ai/graph-cache/\n",
    "docs/02-architecture/decisions/ADR-0001.md": "# ADR-0001\n",
  };
  for (const [rel, content] of Object.entries({ ...defaults, ...files })) {
    if (content === null) continue;
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content);
  }
  return dir;
}
const withConfig = (yaml, extra = {}) => validateRepo(makeRepo({ ".ai/config.yaml": yaml, ...extra }));
const has = (list, re) => list.some((m) => re.test(m));

test("a fully set-up repo is valid with no warnings", () => {
  const r = validateRepo(makeRepo());
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.version, "0.1.0");
});

test("missing config is an input error", () => {
  assert.throws(() => validateRepo(makeRepo({ ".ai/config.yaml": null })), InputError);
});

test("unparseable YAML is an input error", () => {
  assert.throws(() => withConfig("platform: [unclosed"), InputError);
});

test("version ranges are rejected", () => {
  const r = withConfig(VALID_CONFIG.replace('"0.1.0"', '"^0.1.0"'));
  assert.ok(has(r.errors, /exact version/));
});

test("unquoted numeric-looking version is rejected", () => {
  const r = withConfig(VALID_CONFIG.replace('"0.1.0"', "0.1"));
  assert.ok(has(r.errors, /quoted string/));
});

test("unreleased version is rejected", () => {
  const r = withConfig(VALID_CONFIG.replace('"0.1.0"', '"9.9.9"'));
  assert.ok(has(r.errors, /not a released version/));
});

test("unknown profile is rejected", () => {
  const r = withConfig(VALID_CONFIG.replace("supabase]", "supabase, rails]"));
  assert.ok(has(r.errors, /unknown profile "rails"/));
});

test("unknown keys are rejected (typo protection)", () => {
  const r = withConfig(VALID_CONFIG + "qualty_gate: {}\n");
  assert.ok(has(r.errors, /unknown key "qualty_gate"/));
});

test("required Quality Gate without .quality-gate.json is an error", () => {
  const r = validateRepo(makeRepo({ ".quality-gate.json": null }));
  assert.ok(has(r.errors, /\.quality-gate\.json not found/));
});

test("ADR folder not covered by Quality Gate context_files warns (the blmg-crm case)", () => {
  const r = validateRepo(makeRepo({ ".quality-gate.json": JSON.stringify({ extends: "marketink" }) }));
  assert.deepEqual(r.errors, []);
  assert.ok(has(r.warnings, /won't reach the Quality Gate AI review/));
});

test("enabled graph cache that isn't gitignored warns", () => {
  const r = validateRepo(makeRepo({ ".gitignore": "node_modules/\n" }));
  assert.ok(has(r.warnings, /not in \.gitignore/));
});

test("missing Quality Gate workflow warns", () => {
  const r = validateRepo(makeRepo({ ".github/workflows/quality-gate.yml": null }));
  assert.ok(has(r.warnings, /no \.github\/workflows/));
});

test("claude.stop_check is validated", () => {
  const ok = withConfig(VALID_CONFIG + "claude:\n  stop_check:\n    command: pnpm run lint\n    max_attempts: 2\n");
  assert.deepEqual(ok.errors, []);
  const bad = withConfig(VALID_CONFIG + "claude:\n  stop_check:\n    command: \"\"\n    max_attempts: 9\n    retries: 1\n");
  assert.ok(has(bad.errors, /command must be a non-empty string/));
  assert.ok(has(bad.errors, /max_attempts must be a whole number/));
  assert.ok(has(bad.errors, /unknown key "retries"/));
});

// standards.level and standards.waivers --------------------------------------------
// Replaces the standards block; adds overlays: [marketink] unless the block sets overlays itself.
const withStandards = (block, today = "2027-01-15") => {
  const b = /^  overlays:/m.test(block) ? block : `${block}  overlays: [marketink]\n`;
  return validateRepo(makeRepo({ ".ai/config.yaml": VALID_CONFIG.replace(/standards:\n(  .*\n)+/, `standards:\n${b}`) }), { today });
};

test("standards.level: unset warns and means production; a bad value is an error", () => {
  const unset = withStandards("  profiles: [nextjs]\n");
  assert.deepEqual(unset.errors, []);
  assert.ok(has(unset.warnings, /standards\.level is not set, so every rule applies \(production\)/));
  assert.deepEqual(withStandards("  level: production\n  profiles: [nextjs]\n").warnings, []);
  assert.ok(has(withStandards("  level: prod\n  profiles: [nextjs]\n").errors, /standards\.level must be mvp or production/));
});

test("standards.waivers: a valid waiver passes", () => {
  const r = withStandards("  level: production\n  profiles: [nextjs]\n  waivers:\n    - rule: SEC-G06\n      reason: internal tool behind the VPN\n      until: 2027-06-30\n");
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
});

test("standards.waivers: the waiver holds through its last day, then fails", () => {
  const w = "  level: production\n  profiles: [nextjs]\n  waivers:\n    - rule: SEC-G06\n      reason: internal tool behind the VPN\n      until: 2027-01-15\n";
  assert.deepEqual(withStandards(w, "2027-01-15").errors, []);
  assert.ok(has(withStandards(w, "2027-01-16").errors, /SEC-G06\): waiver expired on 2027-01-15/));
});

test("standards.waivers: unknown rule, missing reason, bad date, duplicates and extra keys are errors", () => {
  const r = withStandards(
    "  level: production\n  profiles: [nextjs]\n  waivers:\n" +
      "    - rule: SEC-G99\n      reason: does not exist anywhere\n      until: 2027-06-30\n" +
      "    - rule: SEC-G06\n      reason: short\n      until: 2027-02-30\n" +
      "    - rule: SEC-G06\n      reason: second waiver of the same rule\n      until: 2027-06-30\n      owner: me\n" +
      "    - just-a-string\n",
  );
  assert.ok(has(r.errors, /unknown rule "SEC-G99"/));
  assert.ok(has(r.errors, /reason must say why/));
  assert.ok(has(r.errors, /until must be a date written YYYY-MM-DD \(got "2027-02-30"\)/));
  assert.ok(has(r.errors, /rule waived twice/));
  assert.ok(has(r.errors, /unknown key "owner"/));
  assert.ok(has(r.errors, /waivers\[3\] must be a mapping/));
  assert.ok(has(withStandards("  profiles: [nextjs]\n  waivers: SEC-G06\n").errors, /must be a list/));
});

test("standards.waivers: a waiver with no effect warns", () => {
  const r = withStandards("  level: production\n  profiles: [nextjs]\n  waivers:\n    - rule: SUPA-12\n      reason: supabase is not used in this repo\n      until: 2027-06-30\n");
  assert.deepEqual(r.errors, []);
  assert.ok(has(r.warnings, /profile "supabase", which this repo doesn't use/));
  const mvp = withStandards("  level: mvp\n  profiles: [nextjs]\n  waivers:\n    - rule: SEC-G06\n      reason: internal tool behind the VPN\n      until: 2027-06-30\n");
  assert.deepEqual(mvp.errors, []);
  assert.ok(has(mvp.warnings, /SEC-G06\): a production rule doesn't apply at level mvp/));
});

test("standards.overlays: known overlays pass; unknown or duplicate fail; MarketInk Quality Gate without the overlay warns", () => {
  assert.deepEqual(withStandards("  level: mvp\n  profiles: [nextjs]\n  overlays: [marketink]\n").warnings, []);
  assert.ok(has(withStandards("  level: mvp\n  profiles: [nextjs]\n  overlays: [acme]\n").errors, /unknown overlay "acme"/));
  assert.ok(has(withStandards("  level: mvp\n  profiles: [nextjs]\n  overlays: [marketink, marketink]\n").errors, /lists "marketink" twice/));
  const none = withStandards("  level: mvp\n  profiles: [nextjs]\n  overlays: []\n");
  assert.deepEqual(none.errors, []);
  assert.ok(has(none.warnings, /uses the MarketInk Quality Gate but not the "marketink" overlay/));
});

test("standards.waivers: waiving an overlay rule without the overlay has no effect", () => {
  const r = withStandards(
    "  level: mvp\n  profiles: [supabase]\n  overlays: []\n  waivers:\n    - rule: SUPA-15\n      reason: this repo owns its whole project\n      until: 2027-06-30\n",
  );
  assert.deepEqual(r.errors, []);
  assert.ok(has(r.warnings, /SUPA-15\): rule belongs to overlay "marketink"/));
});

test("CLI exit codes: 0 valid, 1 invalid, 2 bad input", () => {
  const run = (dir) => spawnSync(process.execPath, [CLI, dir], { encoding: "utf8" }).status;
  assert.equal(run(makeRepo()), 0);
  assert.equal(run(makeRepo({ ".ai/config.yaml": VALID_CONFIG.replace('"0.1.0"', '"9.9.9"') })), 1);
  assert.equal(run(makeRepo({ ".ai/config.yaml": null })), 2);
});

test("CLI --json output is machine-readable", () => {
  const out = spawnSync(process.execPath, [CLI, makeRepo(), "--json"], { encoding: "utf8" }).stdout;
  const parsed = JSON.parse(out);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.version, "0.1.0");
});
