#!/usr/bin/env node
/*
 * Print the MarketInk standards that apply to the current repo, so Claude
 * loads only what a task needs.
 *
 *   show-standards.mjs                     global + this repo's profiles
 *   show-standards.mjs --area security     only some global areas (comma list)
 *   show-standards.mjs --profile supabase  only some stack profiles (comma list)
 *   show-standards.mjs --list              list what's available, no rule text
 *
 * --area and --profile can be combined; giving either one drops the other kind
 * unless it is also given. Profiles default to .ai/config.yaml standards.profiles.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadRepoConfig } from "../../../hooks/lib/config.mjs";

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const STD = path.join(PLUGIN_ROOT, "standards");

const list = (dir) => fs.readdirSync(path.join(STD, dir)).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3)).sort();
const body = (dir, id) =>
  fs.readFileSync(path.join(STD, dir, `${id}.md`), "utf8").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
const status = (dir, id) =>
  (fs.readFileSync(path.join(STD, dir, `${id}.md`), "utf8").match(/^status:\s*(\w+)/m) || [, "unknown"])[1];

function argList(args, flag) {
  const i = args.indexOf(flag);
  if (i === -1) return null;
  return String(args[i + 1] || "").split(",").map((s) => s.trim()).filter(Boolean);
}

export function render(cwd, args) {
  const areasAll = list("global");
  const profilesAll = list("stacks");
  const repoProfiles = loadRepoConfig(cwd)?.config?.standards?.profiles ?? [];

  if (args.includes("--list")) {
    return [
      `Global areas: ${areasAll.join(", ")}`,
      `Stack profiles: ${profilesAll.map((p) => `${p} (${status("stacks", p)})`).join(", ")}`,
      `This repo's profiles: ${repoProfiles.length ? repoProfiles.join(", ") : "none (no .ai/config.yaml?)"}`,
    ].join("\n");
  }

  const areaArg = argList(args, "--area");
  const profileArg = argList(args, "--profile");
  const areas = areaArg ?? (profileArg ? [] : areasAll);
  const profiles = profileArg ?? (areaArg ? [] : repoProfiles);

  const out = [];
  const unknown = [];
  for (const a of areas) areasAll.includes(a) ? out.push(body("global", a)) : unknown.push(`area "${a}"`);
  for (const p of profiles) {
    if (!profilesAll.includes(p)) unknown.push(`profile "${p}"`);
    else if (status("stacks", p) === "draft") out.push(`# ${p}\n\n(Draft profile: no rules yet.)`);
    else out.push(body("stacks", p));
  }
  if (unknown.length) out.push(`Unknown: ${unknown.join(", ")}. Run with --list to see what exists.`);
  return out.join("\n\n---\n\n");
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1]);
if (invokedDirectly) console.log(render(process.cwd(), process.argv.slice(2)));
