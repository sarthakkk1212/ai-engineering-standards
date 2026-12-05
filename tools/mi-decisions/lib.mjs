/*
 * Decision records (ADRs): parse, load, search, validate, scaffold, supersede, migrate.
 * Zero dependencies (runs from the installed plugin, which has no node_modules).
 *
 * Two formats are read:
 *  - frontmatter: a YAML block at the top (decisions/TEMPLATE.md), the target format;
 *  - legacy: "# ADR-0006: Title" then "- Status: Accepted" or "**Status:** Accepted" lines,
 *    as in blmg-crm's existing ADRs. Legacy files work as-is; `migrate` converts them.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseConfigYaml, loadRepoConfig } from "../../hooks/lib/config.mjs";

export const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const STATUSES = ["proposed", "accepted", "superseded", "deprecated", "rejected"];
export const CATEGORIES = ["architecture", "technology", "security", "product_requirement", "engineering_convention"];
const ADR_FILE = /^(ADR|ORG)-\d{4}.*\.md$/i;
const ID_IN_TEXT = /\b(?:ADR|ORG)-\d{4}\b/g;
const LEGACY_KEYS = { date: "date", status: "status", deciders: "deciders", supersedes: "supersedes", "superseded by": "superseded_by" };

const toPosix = (p) => p.split(path.sep).join("/");
const asList = (v) => (v == null ? [] : Array.isArray(v) ? v.map(String) : [String(v)]);
const idsIn = (text) => [...new Set(String(text || "").match(ID_IN_TEXT) || [])];

// ---------------------------------------------------------------- parsing ---

function sectionAfter(body, heading) {
  const lines = body.split(/\r?\n/);
  const start = lines.findIndex((l) => new RegExp(`^##\\s+${heading}\\b`, "i").test(l));
  if (start === -1) return "";
  const end = lines.findIndex((l, i) => i > start && /^##\s(?!#)/.test(l));
  return lines.slice(start + 1, end === -1 ? undefined : end).join("\n").trim();
}

function parseLegacyHead(body) {
  const head = body.split(/^## /m)[0];
  const lines = head.split(/\r?\n/);
  const out = {};
  for (let i = 0; i < lines.length; i++) {
    const m =
      /^\s*(?:[-*]\s+)?\*\*([A-Za-z][A-Za-z ]*?):\*\*\s*(.*)$/.exec(lines[i]) ||
      /^\s*[-*]\s+([A-Za-z][A-Za-z ]*?):\s+(.*)$/.exec(lines[i]);
    if (!m) continue;
    const key = LEGACY_KEYS[m[1].trim().toLowerCase()];
    if (!key) continue;
    let value = m[2];
    // Continuation lines (indented, not a new "- Key:" item) belong to this value.
    while (i + 1 < lines.length && /^\s{2,}\S/.test(lines[i + 1]) && !/^\s*[-*]\s+\w[\w ]*:/.test(lines[i + 1])) {
      value += " " + lines[++i].trim();
    }
    out[key] = value.trim();
  }
  return out;
}

function normaliseStatus(raw) {
  const text = String(raw || "").replace(/\*/g, "").trim();
  const first = (text.match(/^[A-Za-z]+/) || [""])[0].toLowerCase();
  if (!STATUSES.includes(first)) return { status: null, note: text || null };
  const note = text.slice(first.length).replace(/^[\s—–:,-]+/, "").trim();
  return { status: first, note: note || null };
}

/** Parse one ADR file's text. Never throws; problems go to .errors / .warnings. */
export function parseAdr(text, file = "") {
  const adr = {
    id: null, title: null, status: null, statusNote: null, date: null, category: null, scope: null,
    deciders: [], supersedes: [], supersededBy: [], related: [], appliesTo: [],
    format: "legacy", path: file, decision: "", body: "", errors: [], warnings: [],
  };
  let body = text;
  const fm = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (fm) {
    adr.format = "frontmatter";
    body = text.slice(fm[0].length);
    let meta = {};
    try {
      meta = parseConfigYaml(fm[1]) || {};
    } catch (e) {
      adr.errors.push(`frontmatter: ${e.message}`);
    }
    adr.id = meta.id ? String(meta.id) : null;
    adr.title = meta.title ? String(meta.title) : null;
    const st = normaliseStatus(meta.status);
    adr.status = st.status;
    adr.statusNote = meta.status_note ? String(meta.status_note) : st.note;
    if (meta.status != null && !st.status) adr.errors.push(`status "${meta.status}" is not one of ${STATUSES.join(", ")}`);
    adr.date = meta.date != null ? String(meta.date) : null;
    adr.category = meta.category ?? null;
    adr.scope = meta.scope ?? null;
    adr.deciders = asList(meta.deciders);
    adr.supersedes = asList(meta.supersedes);
    adr.supersededBy = asList(meta.superseded_by);
    adr.related = asList(meta.related);
    adr.appliesTo = asList(meta.applies_to);
  }
  const h1 = /^#\s+((?:ADR|ORG)-\d{4})\s*[:—–-]\s*(.+?)\s*$/m.exec(body);
  if (h1) {
    adr.id ??= h1[1];
    adr.title ??= h1[2].replace(/[`*]/g, "");
  }
  if (adr.format === "legacy") {
    const head = parseLegacyHead(body);
    const st = normaliseStatus(head.status);
    adr.status = st.status;
    adr.statusNote = st.note;
    adr.date = head.date ? head.date.replace(/\*/g, "").trim() : null;
    adr.deciders = head.deciders ? head.deciders.split(/,\s*/).map((s) => s.trim()).filter(Boolean) : [];
    adr.supersedes = idsIn(head.supersedes);
    const noteNamesSuccessor = st.status === "superseded" || /supersed/i.test(st.note || "");
    adr.supersededBy = [...new Set([...idsIn(head.superseded_by), ...(noteNamesSuccessor ? idsIn(st.note) : [])])];
    if (head.superseded_by && !adr.supersededBy.length) adr.statusNote = [adr.statusNote, `superseded by: ${head.superseded_by}`].filter(Boolean).join("; ");
    adr.scope = "repository";
  }
  adr.body = body;
  adr.decision = sectionAfter(body, "Decision");
  return adr;
}

// ---------------------------------------------------------------- loading ---

function readDir(dir, scope) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => ADR_FILE.test(f))
    .sort()
    .map((f) => {
      const file = path.join(dir, f);
      const adr = parseAdr(fs.readFileSync(file, "utf8"), file);
      adr.scope ??= scope;
      adr.sourceScope = scope;
      adr.stem = f.replace(/\.md$/i, "");
      return adr;
    });
}

/** Load repo + org decisions for the repo containing `cwd`. */
export function loadDecisions(cwd, { scope = "all", platformRoot = PLUGIN_ROOT } = {}) {
  const loaded = loadRepoConfig(cwd);
  const cfg = loaded?.config?.decisions || {};
  const repoRoot = loaded?.root || null;
  const sources = [];
  if (repoRoot && cfg.repository_scope !== false && scope !== "org") {
    for (const p of asList(cfg.paths)) sources.push({ scope: "repository", dir: path.join(repoRoot, p) });
  }
  if (cfg.organization_scope !== false && scope !== "repo") {
    sources.push({ scope: "organization", dir: path.join(platformRoot, "decisions", "org") });
  }
  const adrs = sources.flatMap((s) => readDir(s.dir, s.scope));
  // Stable keys: the id when unique, else the file name (legacy repos reuse numbers).
  const count = new Map();
  for (const a of adrs) if (a.id) count.set(a.id, (count.get(a.id) || 0) + 1);
  for (const a of adrs) a.key = a.id && count.get(a.id) === 1 ? a.id : a.stem;
  return { repoRoot, sources, adrs };
}

export function findAdr(adrs, ref) {
  const r = String(ref).replace(/\.md$/i, "").toLowerCase();
  const exact = adrs.filter((a) => a.key.toLowerCase() === r || a.stem.toLowerCase() === r);
  if (exact.length) return exact;
  return adrs.filter((a) => (a.id || "").toLowerCase() === r);
}

// ----------------------------------------------------------------- search ---

const STOP = new Set(
  "a an and are as at be by can do does for from has have how i if in is it its of on or should that the this to use used we what when where which who why will with without our you your".split(" "),
);
// Light suffix stripping so "archive", "archived", "archives" and "archiving" meet at "archiv".
const stem = (w) => {
  if (w.length <= 4) return w;
  const s = w.replace(/ies$/, "y").replace(/(ing|ed|es|s)$/, "");
  return s.length > 4 ? s.replace(/e$/, "") : s;
};
export function tokens(text) {
  return String(text || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);
}

const STATUS_WEIGHT = { accepted: 1, proposed: 0.6, superseded: 0.35, deprecated: 0.35, rejected: 0.25 };

export function search(adrs, query, { limit = 5, status = null } = {}) {
  const q = [...new Set(tokens(query))];
  const idRefs = idsIn(query.toUpperCase());
  if (!q.length && !idRefs.length) return [];
  const results = [];
  for (const a of adrs) {
    if (status && a.status !== status) continue;
    const title = new Set(tokens(a.title));
    const decision = tokens(a.decision);
    const decisionSet = new Set(decision);
    const bodyCounts = new Map();
    for (const t of tokens(a.body)) bodyCounts.set(t, (bodyCounts.get(t) || 0) + 1);
    let score = 0;
    let matched = 0;
    for (const t of q) {
      let s = 0;
      if (title.has(t)) s += 5;
      if (decisionSet.has(t)) s += 3;
      const c = bodyCounts.get(t) || 0;
      if (c) s += Math.min(3, Math.log2(1 + c));
      if (s) matched++;
      score += s;
    }
    if (idRefs.includes(a.id)) score += 25;
    if (!score) continue;
    score *= 0.5 + 0.5 * (matched / Math.max(1, q.length)); // reward covering more of the query
    score *= STATUS_WEIGHT[a.status] ?? 0.5;
    results.push({ adr: a, score: Math.round(score * 10) / 10 });
  }
  return results.sort((x, y) => y.score - x.score || x.adr.key.localeCompare(y.adr.key)).slice(0, limit);
}

export function brief(adr, chars = 350) {
  const text = (adr.decision || adr.body.replace(/^#.*$/m, ""))
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#*`>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > chars ? text.slice(0, chars).replace(/\s\S*$/, "") + " …" : text;
}

// --------------------------------------------------------------- for-path ---

export function globToRegExp(pattern) {
  const pat = String(pattern).trim().replace(/^\.?\//, "");
  let re = "";
  for (let i = 0; i < pat.length; i++) {
    const c = pat[i];
    if (c === "*" && pat[i + 1] === "*") {
      if (pat[i + 2] === "/") { re += "(?:.*/)?"; i += 2; } else { re += ".*"; i += 1; }
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  if (pat.endsWith("/")) re += ".*";
  return new RegExp(`^${re}$`, "i");
}

/** ADRs that govern any of `files` (repo-relative or absolute). */
export function forPaths(adrs, files, repoRoot) {
  const rels = files.map((f) => toPosix(path.relative(repoRoot || process.cwd(), path.resolve(repoRoot || process.cwd(), f))));
  const out = [];
  for (const a of adrs) {
    const reasons = [];
    for (const rel of rels) {
      const glob = a.appliesTo.find((g) => globToRegExp(g).test(rel));
      if (glob) reasons.push(`${rel} matches applies_to "${glob}"`);
      else if (rel.includes("/") && a.body.includes(rel)) reasons.push(`mentions ${rel}`);
    }
    if (reasons.length) out.push({ adr: a, reasons: [...new Set(reasons)] });
  }
  const rank = (x) => (STATUS_WEIGHT[x.adr.status] ?? 0.5) * 10 + x.reasons.length;
  return out.sort((x, y) => rank(y) - rank(x));
}

// --------------------------------------------------------------- validate ---

export function validate(adrs, { strict = false } = {}) {
  const errors = [];
  const warnings = [];
  const push = (a, msg, legacyOk) => (a.format === "legacy" && legacyOk && !strict ? warnings : errors).push(`${a.key}: ${msg}`);
  const byId = new Map();
  for (const a of adrs) if (a.id) byId.set(a.id, [...(byId.get(a.id) || []), a]);

  for (const a of adrs) {
    for (const e of a.errors) errors.push(`${a.key}: ${e}`);
    if (!a.id) errors.push(`${a.key}: no id (frontmatter "id" or "# ADR-NNNN: Title" heading)`);
    if (!a.title) errors.push(`${a.key}: no title`);
    if (!a.status) push(a, "no recognised status (one of " + STATUSES.join(", ") + ")", true);
    if (!a.date) push(a, "no date", true);
    if (!a.decision) push(a, 'no "## Decision" section (the Quality Gate reads it as authoritative context)', true);
    if (a.format === "frontmatter") {
      if (!a.category) (strict ? errors : warnings).push(`${a.key}: no category`);
      else if (!CATEGORIES.includes(a.category)) errors.push(`${a.key}: category "${a.category}" is not one of ${CATEGORIES.join(", ")}`);
      if (!["repository", "organization"].includes(a.scope)) errors.push(`${a.key}: scope must be repository or organization`);
    }
    if (a.status === "superseded" && !a.supersededBy.length && !a.statusNote) {
      push(a, "status is superseded but nothing says what superseded it", true);
    }
    for (const [field, refs] of [["supersedes", a.supersedes], ["superseded_by", a.supersededBy], ["related", a.related]]) {
      for (const r of refs) if (!byId.has(r)) push(a, `${field} refers to ${r}, which doesn't exist`, true);
    }
    if (a.format === "frontmatter") {
      for (const r of a.supersedes) {
        for (const old of byId.get(r) || []) {
          if (old.status !== "superseded" && !/supersed/i.test(old.statusNote || "")) {
            errors.push(`${a.key}: supersedes ${r}, but ${old.key} is still "${old.status}" (run mi-decisions supersede)`);
          }
        }
      }
    }
  }
  for (const [id, list] of byId) {
    if (list.length > 1) {
      const allLegacy = list.every((a) => a.format === "legacy");
      (allLegacy && !strict ? warnings : errors).push(
        `${id} is used by ${list.length} files (${list.map((a) => a.stem).join(", ")}); references to ${id} are ambiguous`,
      );
    }
  }
  const legacy = adrs.filter((a) => a.format === "legacy").length;
  const info = legacy ? [`${legacy} of ${adrs.length} ADRs use legacy headers (no frontmatter). \`mi-decisions migrate\` converts them.`] : [];
  return { errors, warnings, info };
}

// ------------------------------------------------------------ new / edits ---

function slugify(title) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
}

export function nextId(dir, prefix) {
  const nums = fs.existsSync(dir)
    ? fs.readdirSync(dir).map((f) => new RegExp(`^${prefix}-(\\d{4})`, "i").exec(f)).filter(Boolean).map((m) => Number(m[1]))
    : [];
  return `${prefix}-${String((nums.length ? Math.max(...nums) : 0) + 1).padStart(4, "0")}`;
}

const today = () => new Date().toISOString().slice(0, 10);
const yamlString = (s) => JSON.stringify(String(s));

/** Fill decisions/TEMPLATE.md. */
export function renderTemplate({ id, title, category, scope, date = today() }, platformRoot = PLUGIN_ROOT) {
  let t = fs.readFileSync(path.join(platformRoot, "decisions", "TEMPLATE.md"), "utf8");
  const set = (key, value) => {
    t = t.replace(new RegExp(`^${key}:.*$`, "m"), `${key}: ${value}`);
  };
  set("id", id);
  set("title", yamlString(title));
  set("category", category);
  set("scope", scope);
  set("status", "proposed");
  set("date", date);
  return t.replace(/^# ADR-XXXX: <Short title>$/m, `# ${id}: ${title}`);
}

/** Create a new ADR file. Returns its path. */
export function createAdr(cwd, { title, category = "architecture", scope = "repository" }, platformRoot = PLUGIN_ROOT) {
  if (!title) throw new Error("a title is required");
  if (!CATEGORIES.includes(category)) throw new Error(`category must be one of ${CATEGORIES.join(", ")}`);
  let dir;
  let prefix;
  if (scope === "organization") {
    if (/[\\/]\.claude[\\/]plugins[\\/]/.test(platformRoot)) {
      throw new Error("org decisions are added by a PR to ai-engineering-standards, not in the installed plugin. Run this from a checkout of that repo.");
    }
    dir = path.join(platformRoot, "decisions", "org");
    prefix = "ORG";
  } else {
    const loaded = loadRepoConfig(cwd);
    const p = asList(loaded?.config?.decisions?.paths)[0];
    if (!loaded || !p) throw new Error("no decisions.paths in .ai/config.yaml");
    dir = path.join(loaded.root, p);
    prefix = "ADR";
  }
  const id = nextId(dir, prefix);
  const file = path.join(dir, `${id}-${slugify(title)}.md`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, renderTemplate({ id, title, category, scope }, platformRoot), { flag: "wx" });
  return file;
}

function setFrontmatterField(text, key, value) {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const line = `${key}: ${value}`;
  const re = new RegExp(`^${key}:.*$`, "m");
  const block = re.test(fm[1]) ? fm[1].replace(re, line) : `${fm[1]}\n${line}`;
  return text.replace(fm[1], block);
}

/** Mark `oldAdr` superseded by `newAdr` in both files. Returns the files changed. */
export function supersede(oldAdr, newAdr) {
  const date = today();
  const changed = [];
  let oldText = fs.readFileSync(oldAdr.path, "utf8");
  if (oldAdr.format === "frontmatter") {
    oldText = setFrontmatterField(oldText, "status", "superseded");
    oldText = setFrontmatterField(oldText, "superseded_by", newAdr.id);
  } else {
    const statusLine = /^(\s*(?:[-*]\s+)?\*{0,2}Status:?\*{0,2}:?\s*).*$/im;
    if (!statusLine.test(oldText)) throw new Error(`${oldAdr.key}: no Status line to update`);
    oldText = oldText.replace(statusLine, `$1Superseded by ${newAdr.id} (${date})`);
  }
  fs.writeFileSync(oldAdr.path, oldText);
  changed.push(oldAdr.path);
  if (newAdr.format === "frontmatter") {
    let newText = fs.readFileSync(newAdr.path, "utf8");
    newText = setFrontmatterField(newText, "supersedes", oldAdr.id);
    fs.writeFileSync(newAdr.path, newText);
    changed.push(newAdr.path);
  }
  return changed;
}

/** Convert a legacy ADR's text to frontmatter. The body is kept, minus the Status and Date lines it replaces. */
export function migrateText(text) {
  const a = parseAdr(text);
  if (a.format !== "legacy") return null;
  const lines = [
    "---",
    `id: ${a.id}`,
    `title: ${yamlString(a.title)}`,
    "category: null              # TODO: architecture | technology | security | product_requirement | engineering_convention",
    "scope: repository",
    `status: ${a.status ?? "accepted"}`,
    ...(a.statusNote ? [`status_note: ${yamlString(a.statusNote)}`] : []),
    `date: ${a.date ? yamlString(a.date) : "null"}`,
    `deciders: [${a.deciders.map(yamlString).join(", ")}]`,
    `supersedes: ${a.supersedes.length ? `[${a.supersedes.join(", ")}]` : "null"}`,
    `superseded_by: ${a.supersededBy.length ? `[${a.supersededBy.join(", ")}]` : "null"}`,
    "related: []",
    "applies_to: []",
    "---",
  ];
  const head = text.split(/^## /m)[0];
  const kept = [];
  const headLines = head.split(/\r?\n/);
  for (let i = 0; i < headLines.length; i++) {
    if (/^\s*(?:[-*]\s+)?\*{0,2}(Status|Date):\*{0,2}/i.test(headLines[i])) {
      // Also drop the indented continuation lines of a wrapped value.
      while (i + 1 < headLines.length && /^\s{2,}\S/.test(headLines[i + 1]) && !/^\s*[-*]\s+\w[\w ]*:/.test(headLines[i + 1])) i++;
      continue;
    }
    kept.push(headLines[i]);
  }
  const cleanedHead = kept.join("\n");
  return `${lines.join("\n")}\n${cleanedHead}${text.slice(head.length)}`;
}
