#!/usr/bin/env node
// PreToolUse (Bash, PowerShell): shell guardrails.
//  - Stop Supabase commands that change a shared or remote database by hand
//    (SUPA-03, SUPA-16). Migrations reach shared databases only through CI/CD.
//    Local-only variants are allowed.
//  - Stop shell commands that write, copy, move or delete a real .env file
//    (SEC-G02), the same files guard-files protects from the edit tools.
//    Reading .env is not blocked here.
//
// Each piece of a compound command (split on && || ; | and newlines) is
// checked on its own, so a flag in one piece can't excuse another piece.
// This is text matching, not a shell parser: it errs on the side of blocking.

import { readInput, preToolDecision, safely } from "./lib/io.mjs";
import { isSecretEnvFile } from "./lib/env-files.mjs";

const SUPABASE_RULES = [
  {
    test: (c) => /\bsupabase\s+db\s+push\b/.test(c) && !/--local\b|--dry-run\b/.test(c),
    decision: "deny",
    reason:
      "marketink guard (SUPA-03): `supabase db push` applies migrations to a remote database. " +
      "Migrations reach shared and production databases only through the CI/CD pipeline. " +
      "Use `supabase db reset` on the local stack to test, then open a PR.",
  },
  {
    test: (c) => /\bsupabase\s+db\s+reset\b/.test(c) && /--linked\b|--db-url\b/.test(c),
    decision: "deny",
    reason:
      "marketink guard (SUPA-03): `supabase db reset --linked/--db-url` wipes a remote database. " +
      "Only reset the local stack (`supabase db reset` without --linked).",
  },
  {
    test: (c) => /\bsupabase\s+migration\s+repair\b/.test(c),
    decision: "ask",
    reason:
      "marketink guard (SUPA-16): `supabase migration repair` rewrites the migration ledger, which may be " +
      "shared with other apps. Approve only if you are sure every affected row belongs to this repo.",
  },
];

// Commands (bash, cmd and PowerShell, with common PowerShell aliases) that
// change the files they are given. Compared in lower case.
const FILE_WRITERS = new Set([
  "tee", "cp", "mv", "rm", "touch", "truncate", "dd", "ln", "install",
  "copy", "move", "del", "erase", "ren", "rename",
  "set-content", "add-content", "clear-content", "out-file", "new-item", "remove-item",
  "copy-item", "move-item", "rename-item", "sc", "ac", "ni", "ri", "cpi", "mi", "rni",
]);
const IN_PLACE_EDITORS = new Set(["sed", "perl"]);
const DOTNET_WRITE = /\[(system\.)?io\.file\]::(write|append|create|delete|copy|move|replace)/i;
const REDIRECT = /(?:^|[^<>=-])(?:\d|\*)?>>?\s*("[^"]*"|'[^']*'|[^\s;&|<>]+)/g;

const unquote = (s) => s.replace(/^["']|["']$/g, "");
const tokens = (segment) => (segment.match(/"[^"]*"|'[^']*'|[^\s"']+/g) || []).map(unquote);

/** Split a command line into pieces at && || ; | and newlines. */
export function segments(cmd) {
  return cmd.split(/&&|\|\||[;|\n]/).map((s) => s.trim()).filter(Boolean);
}

/** The .env file a shell piece writes to, or null. */
export function envWriteTarget(segment) {
  for (const m of segment.matchAll(REDIRECT)) {
    const target = unquote(m[1]);
    if (isSecretEnvFile(target)) return target;
  }
  const words = tokens(segment);
  const envFile = words.find((w) => isSecretEnvFile(w));
  if (!envFile) return null;

  // Skip `sudo`, `env`, `VAR=value` and PowerShell's `&` call operator to find the command.
  let i = 0;
  while (i < words.length && (/^(sudo|env|&)$/i.test(words[i]) || /^\w+=/.test(words[i]))) i++;
  const command = (words[i] || "").toLowerCase().replace(/\.exe$/, "");

  if (FILE_WRITERS.has(command)) return envFile;
  if (IN_PLACE_EDITORS.has(command) && words.some((w) => /^-i|^--in-place/.test(w))) return envFile;
  if (DOTNET_WRITE.test(segment)) return envFile;
  return null;
}

export function decide(input) {
  const cmd = String(input?.tool_input?.command || "");
  for (const segment of segments(cmd)) {
    for (const rule of SUPABASE_RULES) {
      if (rule.test(segment)) return { decision: rule.decision, reason: rule.reason };
    }
    const envFile = envWriteTarget(segment);
    if (envFile) {
      return {
        decision: "deny",
        reason:
          `marketink guard (SEC-G02): this command changes ${envFile}, which holds live secrets and must not be ` +
          "changed by Claude, from the edit tools or the shell. Tell the developer which variable to add or change " +
          "and let them do it. Template files such as .env.example can be edited.",
      };
    }
  }
  return null;
}

safely(() => {
  const d = decide(readInput());
  if (d) preToolDecision(d.decision, d.reason);
});
