// Fails if the frontend selects "*" from questions (or embeds questions(*)).
// model_answer / hints / notes_to_gpt are not selectable through the REST table any more
// (supabase/migrations/20261226000000_close_rls_gaps.sql), so such a query returns "permission denied".
// Use QUESTION_COLUMNS from src/lib/questionColumns.ts and getQuestionSecrets() from src/lib/questionSecrets.ts.
//   node scripts/check-question-selects.mjs
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const bad = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (!p.includes("integrations")) walk(p); continue; }
    if (!/\.(ts|tsx)$/.test(name)) continue;
    const text = readFileSync(p, "utf8");
    const line = (i) => text.slice(0, i).split("\n").length;
    // from("questions") ... .select("*") / select() with no list, before the next statement end
    for (const m of text.matchAll(/from\(\s*["']questions["']\s*\)/g)) {
      const rest = text.slice(m.index, m.index + 500).split(";")[0];
      if (/\.(insert|update|upsert|delete)\(/.test(rest)) {
        if (/\.select\(\s*\)/.test(rest) || /\.select\(\s*["'`]\*["'`]/.test(rest)) bad.push(`${p}:${line(m.index)} write returns all columns (use .select("id"))`);
        continue;
      }
      if (/\.select\(\s*["'`]\*["'`]/.test(rest) || /\.select\(\s*\)/.test(rest)) bad.push(`${p}:${line(m.index)} select("*") on questions`);
    }
    for (const m of text.matchAll(/questions[!\w]*\(\s*\*/g)) bad.push(`${p}:${line(m.index)} embedded questions(*)`);
  }
}
walk("src");
if (bad.length) { console.error("Selecting all question columns is not allowed:\n" + bad.join("\n")); process.exit(1); }
console.log("ok: no select('*') on questions");
