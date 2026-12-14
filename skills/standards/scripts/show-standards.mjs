#!/usr/bin/env node
/*
 * Print the MarketInk standards that apply to the current repo, so Claude
 * loads only what a task needs.
 *
 *   show-standards.mjs                     global + this repo's profiles, at its level
 *   show-standards.mjs --area security     only some global areas (comma list)
 *   show-standards.mjs --profile supabase  only some stack profiles (comma list)
 *   show-standards.mjs --level production  override the repo's level (mvp | production)
 *   show-standards.mjs --production-only   only rules that production adds (for readiness)
 *   show-standards.mjs --list              list what's available, no rule text
 *   show-standards.mjs --full              also print each rule's Applies-to and Source
 *
 * --area and --profile can be combined; giving either one drops the other kind
 * unless it is also given. Profiles default to .ai/config.yaml standards.profiles,
 * the level to standards.level (production when unset). Waived rules are shown
 * with their waiver so reviewers don't report them. Overlays listed in
 * standards.overlays add their notes under core rules and their own rules after
 * the core file they extend.
 */

import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { loadRepoConfig } from "../../../hooks/lib/config.mjs";
import {
  LEVELS,
  collectNotes,
  knownOverlays,
  loadOverlay,
  loadStandards,
  renderFile,
  repoLevel,
  waiverStatus,
} from "../../../hooks/lib/standards.mjs";

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const STD = path.join(PLUGIN_ROOT, "standards");
const OVERLAYS = path.join(PLUGIN_ROOT, "overlays");

function argList(args, flag) {
  const i = args.indexOf(flag);
  if (i === -1) return null;
  return String(args[i + 1] || "").split(",").map((s) => s.trim()).filter(Boolean);
}

export function render(cwd, args, { on } = {}) {
  const files = loadStandards(STD);
  const areasAll = files.filter((f) => f.dir === "global").map((f) => f.id);
  const profilesAll = files.filter((f) => f.dir === "stacks").map((f) => f.id);
  const config = loadRepoConfig(cwd)?.config;
  const repoProfiles = config?.standards?.profiles ?? [];
  const levelArg = argList(args, "--level")?.[0];
  if (levelArg && !LEVELS.includes(levelArg)) return `Unknown level "${levelArg}". Use one of: ${LEVELS.join(", ")}.`;
  const level = levelArg ?? repoLevel(config);
  const levelSource = levelArg ? "--level" : config?.standards?.level ? ".ai/config.yaml" : "default: standards.level not set";
  const productionOnly = args.includes("--production-only");
  const full = args.includes("--full");
  const { active: waivers, expired } = waiverStatus(config, on);
  const overlaysAll = knownOverlays(OVERLAYS);
  const repoOverlays = Array.isArray(config?.standards?.overlays) ? config.standards.overlays : [];
  const overlayFiles = repoOverlays.filter((o) => overlaysAll.includes(o)).flatMap((o) => loadOverlay(OVERLAYS, o));
  const notes = collectNotes(overlayFiles);

  if (args.includes("--list")) {
    const status = (id) => files.find((f) => f.dir === "stacks" && f.id === id).meta.status || "unknown";
    return [
      `Global areas: ${areasAll.join(", ")}`,
      `Stack profiles: ${profilesAll.map((p) => `${p} (${status(p)})`).join(", ")}`,
      `Overlays: ${overlaysAll.join(", ") || "none"}`,
      `This repo's profiles: ${repoProfiles.length ? repoProfiles.join(", ") : "none (no .ai/config.yaml?)"}`,
      `This repo's overlays: ${repoOverlays.length ? repoOverlays.join(", ") : "none"}`,
      `This repo's level: ${level} (${levelSource})`,
    ].join("\n");
  }

  const areaArg = argList(args, "--area");
  const profileArg = argList(args, "--profile");
  const areas = areaArg ?? (profileArg ? [] : areasAll);
  const profiles = profileArg ?? (areaArg ? [] : repoProfiles);

  const out = [];
  const unknown = [];
  let shown = 0;
  let total = 0;
  const add = (file) => {
    const r = renderFile(file, { level, waivers, productionOnly, notes, full });
    shown += r.shown;
    total += r.total;
    if (r.shown > 0 || r.total === 0) out.push(r.text);
    // The overlays' own rules for this file, after the core rules.
    for (const o of overlayFiles.filter((f) => f.dir === file.dir && f.id === file.id)) {
      const ro = renderFile(o, { level, waivers, productionOnly, full });
      shown += ro.shown;
      total += ro.total;
      if (ro.shown > 0) out.push(ro.text);
    }
  };
  for (const a of areas) {
    const file = files.find((f) => f.dir === "global" && f.id === a);
    file ? add(file) : unknown.push(`area "${a}"`);
  }
  for (const p of profiles) {
    const file = files.find((f) => f.dir === "stacks" && f.id === p);
    if (!file) unknown.push(`profile "${p}"`);
    else if (file.meta.status === "draft") out.push(`# ${p}\n\n(Draft profile: no rules yet.)`);
    else add(file);
  }

  const header = productionOnly
    ? `Production-only rules: ${shown} (what \`level: production\` adds on top of mvp).`
    : `Level: ${level} (${levelSource}) · ${shown} of ${total} rules apply` +
      (level === "mvp" && shown < total ? "; production-only rules are hidden." : ".");
  const notesOut = [header];
  if (repoOverlays.length) notesOut.push(`Overlays: ${repoOverlays.join(", ")}.`);
  if (waivers.size) notesOut.push(`Waived here: ${[...waivers.values()].map((w) => `${w.rule} until ${w.until}`).join(", ")}.`);
  if (expired.length) notesOut.push(`Expired waivers (these rules apply again): ${expired.map((w) => `${w.rule} (ended ${w.until})`).join(", ")}.`);
  const missingOverlays = repoOverlays.filter((o) => !overlaysAll.includes(o));
  if (missingOverlays.length) unknown.push(...missingOverlays.map((o) => `overlay "${o}"`));
  if (unknown.length) out.push(`Unknown: ${unknown.join(", ")}. Run with --list to see what exists.`);
  return [notesOut.join("\n"), ...out].join("\n\n---\n\n");
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1]);
if (invokedDirectly) console.log(render(process.cwd(), process.argv.slice(2)));
