// Guards the platform repo itself: one version everywhere, valid templates,
// and standards files that match their declared profile.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { validateRepo, knownReleases, knownProfiles } from "../tools/mi-config/validate.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const readJson = (rel) => JSON.parse(read(rel));

test("VERSION, package.json, plugin.json, marketplace entry and newest CHANGELOG release agree", () => {
  const version = read("VERSION").trim();
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(readJson("package.json").version, version, "package.json");
  assert.equal(readJson(".claude-plugin/plugin.json").version, version, "plugin.json");
  const entry = readJson(".claude-plugin/marketplace.json").plugins.find((p) => p.name === "marketink");
  assert.ok(entry, "marketplace lists the marketink plugin");
  assert.equal(entry.version, version, "marketplace.json");
  assert.equal(knownReleases(ROOT)[0], version, "newest CHANGELOG release");
});

test("template settings pin the marketplace to the current release tag", () => {
  const version = read("VERSION").trim();
  const s = readJson("templates/repo/.claude/settings.json");
  assert.equal(s.extraKnownMarketplaces["marketink-platform"].source.ref, `v${version}`);
  assert.equal(s.enabledPlugins["marketink@marketink-platform"], true);
});

test("template config pins the current version and passes mi-config with no errors", () => {
  const version = read("VERSION").trim();
  const cfg = parseYaml(read("templates/repo/.ai/config.yaml"));
  assert.equal(cfg.platform.version, version);
  const r = validateRepo(path.join(ROOT, "templates", "repo"));
  assert.deepEqual(r.errors, []);
});

test("all JSON files parse", () => {
  const files = [
    "schemas/repo-config.schema.json",
    "templates/repo/.quality-gate.json",
    "templates/repo/.claude/settings.json",
    ".claude-plugin/marketplace.json",
    ".claude-plugin/plugin.json",
  ];
  for (const f of files) assert.doesNotThrow(() => readJson(f), f);
});

test("schema's profile and version rules match the validator's", () => {
  const schema = readJson("schemas/repo-config.schema.json");
  assert.equal(schema.properties.platform.properties.name.const, "marketink-ai-engineering");
  assert.equal(schema.properties.quality_gate.properties.provider.const, "marketink-quality-gate");
  assert.deepEqual(
    Object.keys(schema.properties).sort(),
    ["claude", "decisions", "knowledge_graph", "platform", "quality_gate", "standards"],
  );
});

// Rule format v2 (compact): rule text, a _Why:_ line, then one meta line
// "_Level:_ … · _Applies to:_ … · _Source:_ … · _Verify:_ …".
const mdFiles = (base) =>
  ["global", "stacks"].flatMap((d) => {
    const dir = path.join(ROOT, base, d);
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => `${base}/${d}/${f}`) : [];
  });
const OVERLAY_DIRS = fs.readdirSync(path.join(ROOT, "overlays"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const CORE_FILES = mdFiles("standards");
const OVERLAY_FILES = OVERLAY_DIRS.flatMap((o) => mdFiles(`overlays/${o}`));

function rulesIn(rel) {
  const text = read(rel);
  const meta = parseYaml(text.match(/^---\r?\n([\s\S]*?)\r?\n---/)[1]);
  // Each rule block starts with "- **ID**". Ids look like SEC-G01 (global) or SUPA-01 (stack).
  const blocks = text.split(/\r?\n(?=- \*\*[A-Z]+-[A-Z]?\d+\*\*)/).slice(1).map((b) => b.split(/\r?\n(?!\s)/)[0]);
  return { meta, rules: blocks.map((block) => ({ id: block.match(/^- \*\*([A-Z]+-[A-Z]?\d+)\*\*/)[1], block })) };
}

test("standards: rule ids are unique across the core and every overlay", () => {
  const seen = new Map();
  for (const rel of [...CORE_FILES, ...OVERLAY_FILES]) {
    for (const { id } of rulesIn(rel).rules) {
      assert.ok(!seen.has(id), `${id} in ${rel} duplicates ${seen.get(id)}`);
      seen.set(id, rel);
    }
  }
  assert.ok(seen.size >= 60, `expected 60+ rules, found ${seen.size}`);
});

test("standards: every active rule has the v2 fields: why, level, applies to, source, verify", () => {
  for (const rel of [...CORE_FILES, ...OVERLAY_FILES]) {
    const { meta, rules } = rulesIn(rel);
    if (meta.status !== "active") continue;
    for (const { id, block } of rules) {
      assert.match(block, /\n\s+_Why:_ \S/, `${id} in ${rel}: no "_Why:_" line`);
      assert.match(
        block,
        /\n\s+_Level:_ (mvp|production) · _Applies to:_ \S.* · _Source:_ \S.* · _Verify:_ \S/,
        `${id} in ${rel}: meta line must be "_Level:_ mvp|production · _Applies to:_ … · _Source:_ … · _Verify:_ …"`,
      );
    }
  }
});

test("standards: the core names no organisation; org specifics live in overlays", () => {
  const ORG = /marketink|blmg|quality gate|`QG:|\bCI:/i;
  for (const rel of [...CORE_FILES, "standards/README.md"]) {
    const hit = read(rel).split(/\r?\n/).findIndex((l) => ORG.test(l));
    assert.equal(hit, -1, `${rel}:${hit + 1} names an organisation or its tooling: "${read(rel).split(/\r?\n/)[hit]}"`);
  }
});

test("overlays: each file extends an existing core file, and every note points at a rule in it", () => {
  for (const rel of OVERLAY_FILES) {
    const core = rel.replace(/^overlays\/[^/]+\//, "standards/");
    assert.ok(fs.existsSync(path.join(ROOT, core)), `${rel} has no matching ${core}`);
    const coreIds = new Set(rulesIn(core).rules.map((r) => r.id));
    for (const m of read(rel).matchAll(/^- ([A-Z]+-[A-Z]?\d+) → /gm)) {
      assert.ok(coreIds.has(m[1]), `${rel}: note for ${m[1]}, which is not a rule in ${core}`);
    }
    const meta = parseYaml(read(rel).match(/^---\r?\n([\s\S]*?)\r?\n---/)[1]);
    assert.equal(meta.overlay, rel.split("/")[1], `${rel} frontmatter overlay`);
  }
});

test("standards: the reader sees every rule, and both levels are in use", async () => {
  const { ruleIndex } = await import("../hooks/lib/standards.mjs");
  const index = ruleIndex(path.join(ROOT, "standards"));
  const levels = [...index.values()].map((r) => r.level);
  assert.ok(levels.includes("mvp") && levels.includes("production"));
  assert.ok(levels.every((l) => l === "mvp" || l === "production"));
  // The approved Phase A splits.
  assert.equal(index.get("SEC-G14").level, "mvp", "per-user limits on money-spending endpoints");
  assert.equal(index.get("SEC-G06").level, "production");
  assert.equal(index.get("TEST-G01").level, "mvp");
  assert.equal(index.get("TEST-G09").level, "production");
});

test("each stack standard declares the profile matching its file name", () => {
  for (const id of knownProfiles(ROOT)) {
    const fm = read(`standards/stacks/${id}.md`).match(/^---\r?\n([\s\S]*?)\r?\n---/);
    assert.ok(fm, `${id}.md has frontmatter`);
    const meta = parseYaml(fm[1]);
    assert.equal(meta.profile, id, `${id}.md profile`);
    assert.ok(["draft", "active", "deprecated"].includes(meta.status), `${id}.md status`);
  }
});
