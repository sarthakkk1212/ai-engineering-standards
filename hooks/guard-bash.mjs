#!/usr/bin/env node
// PreToolUse (Bash): stop Supabase commands that change a shared or remote
// database by hand (SUPA-03, SUPA-16). Migrations reach shared databases only
// through CI/CD. Local-only variants are allowed.

import { readInput, preToolDecision, safely } from "./lib/io.mjs";

const RULES = [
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

export function decide(input) {
  const cmd = String(input?.tool_input?.command || "");
  for (const rule of RULES) {
    if (rule.test(cmd)) return { decision: rule.decision, reason: rule.reason };
  }
  return null;
}

safely(() => {
  const d = decide(readInput());
  if (d) preToolDecision(d.decision, d.reason);
});
