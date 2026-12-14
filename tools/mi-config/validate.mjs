#!/usr/bin/env node
/*
 * mi-config — validate an application repo's .ai/config.yaml against this
 * platform checkout. Read-only: it never writes to the repo it checks.
 *
 *   node tools/mi-config/validate.mjs <repo-path> [--json]
 *
 * Exit codes: 0 valid (warnings allowed) · 1 errors found · 2 bad input.
 *
 * Profile and version checks use THIS checkout of ai-engineering-standards.
 * For an exact answer, run it from the tag that matches the repo's pin.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
// Same zero-dependency reader the hooks use (tested for parity with the `yaml` package),
// so a fresh clone runs mi-config without `npm install`.
import { parseConfigYaml as parseYaml } from "../../hooks/lib/config.mjs";
import { LEVELS, DEFAULT_LEVEL, ruleIndex, isIsoDate, knownOverlays, today as todayIso } from "../../hooks/lib/standards.mjs";

const PLATFORM_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const CONFIG_REL = path.join(".ai", "config.yaml");
const SEMVER_EXACT = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const PROFILE_ID = /^[a-z0-9-]+$/;
// Mirrors quality-gate/baselines/marketink.json → review.context_files.
// Used when a repo's .quality-gate.json doesn't set its own list.
const QG_DEFAULT_CONTEXT_FILES = ["CLAUDE.md", "AGENTS.md", "docs/adr/*.md", "docs/decisions/*.md"];

export class InputError extends Error {}

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const toPosix = (p) => p.split(path.sep).join("/");
const trimSlashes = (p) => toPosix(p).replace(/^\.\//, "").replace(/^\/+|\/+$/g, "");

/** Released versions = `## [x.y.z]` headings in CHANGELOG.md. */
export function knownReleases(platformRoot = PLATFORM_ROOT) {
  const text = fs.readFileSync(path.join(platformRoot, "CHANGELOG.md"), "utf8");
  return [...text.matchAll(/^## \[(\d+\.\d+\.\d+)\]/gm)].map((m) => m[1]);
}

/** Profile ids = file names in standards/stacks/. */
export function knownProfiles(platformRoot = PLATFORM_ROOT) {
  return fs
    .readdirSync(path.join(platformRoot, "standards", "stacks"))
    .filter((f) => f.endsWith(".md"))
    .map((f) => f.slice(0, -3));
}

/**
 * Validate one repo. Returns { configPath, version, errors[], warnings[] }.
 * Throws InputError when the config is missing or not parseable.
 * `today` (YYYY-MM-DD) decides which waivers have expired; tests pass it.
 */
export function validateRepo(repoPath, { platformRoot = PLATFORM_ROOT, today = todayIso() } = {}) {
  const repo = path.resolve(repoPath);
  if (!fs.existsSync(repo) || !fs.statSync(repo).isDirectory()) {
    throw new InputError(`repo path not found or not a directory: ${repo}`);
  }
  const configPath = path.join(repo, CONFIG_REL);
  if (!fs.existsSync(configPath)) {
    throw new InputError(`no ${toPosix(CONFIG_REL)} in ${repo} (copy templates/repo/.ai/config.yaml)`);
  }
  let config;
  try {
    config = parseYaml(fs.readFileSync(configPath, "utf8"));
  } catch (e) {
    throw new InputError(`cannot parse ${toPosix(CONFIG_REL)}: ${e.message}`);
  }

  const errors = [];
  const warnings = [];
  const result = { configPath, version: null, errors, warnings };

  if (!isObj(config)) {
    errors.push("config must be a YAML mapping (key: value)");
    return result;
  }

  const checkKeys = (obj, allowed, where) => {
    for (const k of Object.keys(obj)) {
      if (!allowed.includes(k)) errors.push(`${where}: unknown key "${k}" (allowed: ${allowed.join(", ")})`);
    }
  };
  const section = (key, required) => {
    const v = config[key];
    if (v === undefined) {
      if (required) errors.push(`missing required section "${key}"`);
      return null;
    }
    if (!isObj(v)) {
      errors.push(`"${key}" must be a mapping`);
      return null;
    }
    return v;
  };
  const optBool = (obj, key, where) => {
    if (obj[key] !== undefined && typeof obj[key] !== "boolean") errors.push(`${where}.${key} must be true or false`);
  };
  const optStringArray = (obj, key, where) => {
    const v = obj[key];
    if (v === undefined) return [];
    if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) {
      errors.push(`${where}.${key} must be a list of strings`);
      return [];
    }
    return v;
  };

  checkKeys(config, ["platform", "standards", "decisions", "knowledge_graph", "claude", "quality_gate"], "config");

  // platform ---------------------------------------------------------------
  const platform = section("platform", true);
  if (platform) {
    checkKeys(platform, ["name", "version"], "platform");
    if (platform.name !== "marketink-ai-engineering") {
      errors.push(`platform.name must be "marketink-ai-engineering" (got ${JSON.stringify(platform.name)})`);
    }
    const v = platform.version;
    if (typeof v !== "string") {
      errors.push(`platform.version must be a quoted string like "0.1.0" (got ${JSON.stringify(v)})`);
    } else if (!SEMVER_EXACT.test(v)) {
      errors.push(`platform.version "${v}" must be an exact version (x.y.z) — ranges like ^ or ~ are not allowed; upgrades are reviewed PRs`);
    } else {
      result.version = v;
      const releases = knownReleases(platformRoot);
      if (!releases.includes(v)) {
        errors.push(`platform.version "${v}" is not a released version in this checkout (known: ${releases.join(", ") || "none"})`);
      }
    }
  }

  // standards --------------------------------------------------------------
  const standards = section("standards", true);
  if (standards) {
    checkKeys(standards, ["level", "profiles", "overlays", "waivers"], "standards");
    const profiles = optStringArray(standards, "profiles", "standards");
    if (standards.profiles === undefined) errors.push("standards.profiles is required (use [] for none)");
    const known = knownProfiles(platformRoot);
    const seen = new Set();
    for (const p of profiles) {
      if (seen.has(p)) errors.push(`standards.profiles lists "${p}" twice`);
      seen.add(p);
      if (!PROFILE_ID.test(p)) errors.push(`standards.profiles: "${p}" is not a valid profile id`);
      else if (!known.includes(p)) errors.push(`standards.profiles: unknown profile "${p}" (known: ${known.join(", ")})`);
    }

    if (standards.level === undefined) {
      warnings.push(`standards.level is not set, so every rule applies (${DEFAULT_LEVEL}). Set it to ${LEVELS.join(" or ")}`);
    } else if (!LEVELS.includes(standards.level)) {
      errors.push(`standards.level must be ${LEVELS.join(" or ")} (got ${JSON.stringify(standards.level)})`);
    }

    const overlays = optStringArray(standards, "overlays", "standards");
    const knownOv = knownOverlays(path.join(platformRoot, "overlays"));
    const seenOv = new Set();
    for (const o of overlays) {
      if (seenOv.has(o)) errors.push(`standards.overlays lists "${o}" twice`);
      seenOv.add(o);
      if (!knownOv.includes(o)) errors.push(`standards.overlays: unknown overlay "${o}" (known: ${knownOv.join(", ") || "none"})`);
    }
    if (config.quality_gate?.provider === "marketink-quality-gate" && knownOv.includes("marketink") && !overlays.includes("marketink")) {
      warnings.push(
        'standards.overlays: this repo uses the MarketInk Quality Gate but not the "marketink" overlay, so Claude won\'t see which Quality Gate checks enforce each rule. Add overlays: [marketink]',
      );
    }
    checkWaivers(standards, profiles, { platformRoot, today, errors, warnings, overlays });
  }

  // decisions --------------------------------------------------------------
  const decisions = section("decisions", false);
  let decisionPaths = [];
  if (decisions) {
    checkKeys(decisions, ["organization_scope", "repository_scope", "paths"], "decisions");
    optBool(decisions, "organization_scope", "decisions");
    optBool(decisions, "repository_scope", "decisions");
    decisionPaths = optStringArray(decisions, "paths", "decisions");
    for (const p of decisionPaths) {
      if (!fs.existsSync(path.join(repo, p))) warnings.push(`decisions.paths: "${p}" does not exist in the repo`);
    }
  }

  // knowledge_graph --------------------------------------------------------
  const kg = section("knowledge_graph", false);
  if (kg) {
    checkKeys(kg, ["enabled", "index_path"], "knowledge_graph");
    optBool(kg, "enabled", "knowledge_graph");
    if (kg.index_path !== undefined && typeof kg.index_path !== "string") {
      errors.push("knowledge_graph.index_path must be a string");
    }
    if (kg.enabled === true) {
      const indexPath = trimSlashes(kg.index_path ?? ".ai/graph-cache");
      if (!isGitignored(repo, indexPath)) {
        warnings.push(`knowledge_graph.index_path "${indexPath}" is not in .gitignore — graph data is derived and must not be committed`);
      }
    }
  }

  // claude -----------------------------------------------------------------
  const claude = section("claude", false);
  if (claude) {
    checkKeys(claude, ["stop_check"], "claude");
    const sc = claude.stop_check;
    if (sc !== undefined) {
      if (!isObj(sc)) {
        errors.push("claude.stop_check must be a mapping");
      } else {
        checkKeys(sc, ["command", "max_attempts", "timeout_sec"], "claude.stop_check");
        if (typeof sc.command !== "string" || sc.command.trim() === "") {
          errors.push("claude.stop_check.command must be a non-empty string");
        }
        const intIn = (k, lo, hi) => {
          const v = sc[k];
          if (v !== undefined && !(Number.isInteger(v) && v >= lo && v <= hi)) {
            errors.push(`claude.stop_check.${k} must be a whole number from ${lo} to ${hi}`);
          }
        };
        intIn("max_attempts", 1, 5);
        intIn("timeout_sec", 10, 900);
      }
    }
  }

  // quality_gate -----------------------------------------------------------
  const qg = section("quality_gate", true);
  if (qg) {
    checkKeys(qg, ["provider", "required", "config"], "quality_gate");
    if (qg.provider !== "marketink-quality-gate") {
      errors.push(`quality_gate.provider must be "marketink-quality-gate" (got ${JSON.stringify(qg.provider)})`);
    }
    if (typeof qg.required !== "boolean") errors.push("quality_gate.required must be true or false");
    if (qg.config !== undefined && typeof qg.config !== "string") errors.push("quality_gate.config must be a string");

    const qgRel = typeof qg.config === "string" ? qg.config : ".quality-gate.json";
    const qgPath = path.join(repo, qgRel);
    let qgConfig = null;
    if (!fs.existsSync(qgPath)) {
      (qg.required === true ? errors : warnings).push(`quality_gate: ${qgRel} not found (copy templates/repo/.quality-gate.json)`);
    } else {
      try {
        qgConfig = JSON.parse(fs.readFileSync(qgPath, "utf8"));
      } catch (e) {
        errors.push(`quality_gate: ${qgRel} is not valid JSON: ${e.message}`);
      }
    }
    if (isObj(qgConfig)) {
      if (qgConfig.extends !== "marketink") {
        warnings.push(`quality_gate: ${qgRel} should have "extends": "marketink" to inherit the org baseline`);
      }
      // The Quality Gate only sends ADRs it can find via review.context_files.
      const ctx = Array.isArray(qgConfig.review?.context_files) ? qgConfig.review.context_files : QG_DEFAULT_CONTEXT_FILES;
      for (const p of decisionPaths) {
        const dir = trimSlashes(p);
        const covered = ctx.some((c) => typeof c === "string" && trimSlashes(c).startsWith(dir + "/"));
        if (!covered) {
          warnings.push(`decisions.paths "${dir}" is not in ${qgRel} review.context_files — these ADRs won't reach the Quality Gate AI review (add "${dir}/*.md")`);
        }
      }
    }
    if (qg.required === true && !hasQualityGateWorkflow(repo)) {
      warnings.push("quality_gate.required is true but no .github/workflows/*.yml calls the reusable quality-gate.yml workflow");
    }
  }

  return result;
}

/**
 * standards.waivers: a list of { rule, reason, until }. A waiver skips one rule
 * on purpose, with a written reason, until a date. Expired waivers are errors,
 * so a skipped rule can't be forgotten.
 */
function checkWaivers(standards, profiles, { platformRoot, today, errors, warnings, overlays = [] }) {
  const waivers = standards.waivers;
  if (waivers === undefined || waivers === null) return;
  if (!Array.isArray(waivers)) {
    errors.push("standards.waivers must be a list of { rule, reason, until }");
    return;
  }
  const rules = ruleIndex(path.join(platformRoot, "standards"));
  const level = LEVELS.includes(standards.level) ? standards.level : DEFAULT_LEVEL;
  const seen = new Set();
  waivers.forEach((w, i) => {
    const where = `standards.waivers[${i}]`;
    if (!isObj(w)) {
      errors.push(`${where} must be a mapping with rule, reason and until`);
      return;
    }
    for (const k of Object.keys(w)) {
      if (!["rule", "reason", "until"].includes(k)) errors.push(`${where}: unknown key "${k}" (allowed: rule, reason, until)`);
    }
    const id = typeof w.rule === "string" ? w.rule : null;
    const label = id ? `${where} (${id})` : where;
    if (!id) errors.push(`${where}.rule must be a rule id such as SEC-G06`);
    else if (!rules.has(id)) errors.push(`${label}: unknown rule "${id}"`);
    else {
      if (seen.has(id)) errors.push(`${label}: rule waived twice`);
      seen.add(id);
      const r = rules.get(id);
      if (r.overlay && !overlays.includes(r.overlay)) {
        warnings.push(`${label}: rule belongs to overlay "${r.overlay}", which this repo doesn't use; the waiver has no effect`);
      }
      if (r.dir === "stacks" && !profiles.includes(r.file)) {
        warnings.push(`${label}: rule belongs to profile "${r.file}", which this repo doesn't use; the waiver has no effect`);
      }
      if (r.level === "production" && level === "mvp") {
        warnings.push(`${label}: a production rule doesn't apply at level mvp; the waiver has no effect until the repo moves to production`);
      }
    }
    if (typeof w.reason !== "string" || w.reason.trim().length < 10) {
      errors.push(`${label}.reason must say why, in at least a few words`);
    }
    if (typeof w.until !== "string" || !isIsoDate(w.until)) {
      errors.push(`${label}.until must be a date written YYYY-MM-DD (got ${JSON.stringify(w.until)})`);
    } else if (w.until < today) {
      errors.push(`${label}: waiver expired on ${w.until}. Fix the rule, or renew the waiver with a new date and reason`);
    }
  });
}

function isGitignored(repo, relPath) {
  // mi-graph writes a self-ignoring .gitignore ("*") inside its cache folder.
  const own = path.join(repo, relPath, ".gitignore");
  if (fs.existsSync(own) && /^\*\s*$/m.test(fs.readFileSync(own, "utf8"))) return true;
  const gi = path.join(repo, ".gitignore");
  if (!fs.existsSync(gi)) return false;
  const target = trimSlashes(relPath);
  return fs
    .readFileSync(gi, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && !l.startsWith("!"))
    .map(trimSlashes)
    .some((l) => target === l || target.startsWith(l + "/"));
}

function hasQualityGateWorkflow(repo) {
  const dir = path.join(repo, ".github", "workflows");
  if (!fs.existsSync(dir)) return false;
  return fs
    .readdirSync(dir)
    .filter((f) => /\.ya?ml$/.test(f))
    .some((f) => /quality-gate\.yml@/.test(fs.readFileSync(path.join(dir, f), "utf8")));
}

function main(argv) {
  const args = argv.slice(2);
  const json = args.includes("--json");
  const positional = args.filter((a) => !a.startsWith("--"));
  if (args.includes("--help") || positional.length !== 1) {
    console.log("usage: mi-config <repo-path> [--json]\nValidates <repo>/.ai/config.yaml. Exit: 0 valid, 1 errors, 2 bad input.");
    return args.includes("--help") ? 0 : 2;
  }
  let result;
  try {
    result = validateRepo(positional[0]);
  } catch (e) {
    if (!(e instanceof InputError)) throw e;
    if (json) console.log(JSON.stringify({ ok: false, input_error: e.message }, null, 2));
    else console.error(`mi-config: ${e.message}`);
    return 2;
  }
  const ok = result.errors.length === 0;
  if (json) {
    console.log(JSON.stringify({ ok, ...result }, null, 2));
  } else {
    console.log(`mi-config: ${toPosix(result.configPath)} (platform ${result.version ?? "?"})`);
    for (const e of result.errors) console.log(`  ✖ ${e}`);
    for (const w of result.warnings) console.log(`  ⚠ ${w}`);
    const n = (k, c) => `${c} ${k}${c === 1 ? "" : "s"}`;
    console.log(`${ok ? "VALID" : "INVALID"} (${n("error", result.errors.length)}, ${n("warning", result.warnings.length)})`);
  }
  return ok ? 0 : 1;
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href;
if (invokedDirectly) process.exitCode = main(process.argv);
