// Run with: deno test --no-lock --allow-env supabase/functions/get-signed-url/access_test.ts
import { assertEquals } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import { type AccessDeps, authorizePaths, decide, objectPathFromRef } from "./access.ts";

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const BASE = "https://abc.supabase.co/storage/v1/object";

function deps(over: Partial<AccessDeps> & { referenced?: string[]; admin?: boolean } = {}): AccessDeps & { calls: string[] } {
  const calls: string[] = [];
  return {
    userId: ME,
    isAdmin: over.isAdmin ?? (() => Promise.resolve(over.admin ?? false)),
    canSeeReference: over.canSeeReference ??
      ((p) => {
        calls.push(p);
        return Promise.resolve((over.referenced ?? []).includes(p));
      }),
    calls,
  };
}

Deno.test("objectPathFromRef: public url, signed url, bare path, encoded characters", () => {
  assertEquals(objectPathFromRef(`${BASE}/public/question-images/${ME}/1.png`), `${ME}/1.png`);
  assertEquals(objectPathFromRef(`${BASE}/sign/question-images/${ME}/1.png?token=abc`), `${ME}/1.png`);
  assertEquals(objectPathFromRef(`${ME}/1.png`), `${ME}/1.png`);
  assertEquals(objectPathFromRef(`${BASE}/public/question-images/a%20b/c%2Bd.png`), "a b/c+d.png");
  assertEquals(objectPathFromRef(`${BASE}/public/question-images/course-covers/x.jpg#frag`), "course-covers/x.jpg");
});

Deno.test("objectPathFromRef: rejects traversal, other sites, other buckets, junk", () => {
  for (const bad of [
    "../etc/passwd", `${ME}/../${OTHER}/1.png`, "/abs/path.png", "a//b.png", "./x.png", "", "   ", null, undefined, 42, {}, [],
    "https://evil.example.com/question-images/x.png", `${BASE}/public/question-images/%2e%2e/secret.png`,
    `${BASE}/public/question-images/a%00b.png`, "x".repeat(501),
  ]) assertEquals(objectPathFromRef(bad), null, String(bad));
});

Deno.test("decide: own folder is allowed without asking the database", async () => {
  const d = deps();
  assertEquals(await decide(`${ME}/1.png`, d), { allowed: true, reason: "own folder" });
  assertEquals(d.calls.length, 0);
  assertEquals((await decide(`${ME.toUpperCase()}/1.png`, deps())).allowed, true); // case-insensitive uuid
});

Deno.test("decide: another user's folder is NOT allowed just because it is in the bucket", async () => {
  assertEquals(await decide(`${OTHER}/1.png`, deps()), { allowed: false, reason: "not allowed" });
  // a path that merely contains my id later on is not my folder
  assertEquals((await decide(`${OTHER}/${ME}/1.png`, deps())).allowed, false);
  assertEquals((await decide(`student-work/${ME}.png`, deps())).allowed, false);
});

Deno.test("decide: admin is allowed; referenced file is allowed; unreferenced is not", async () => {
  assertEquals((await decide(`${OTHER}/1.png`, deps({ admin: true }))).reason, "admin");
  assertEquals(await decide(`${OTHER}/1.png`, deps({ referenced: [`${OTHER}/1.png`] })), { allowed: true, reason: "referenced" });
  assertEquals((await decide(`${OTHER}/2.png`, deps({ referenced: [`${OTHER}/1.png`] }))).allowed, false);
});

Deno.test("decide: fails closed when the database check errors", async () => {
  const boom = () => Promise.reject(new Error("rpc missing"));
  assertEquals(await decide(`${OTHER}/1.png`, deps({ canSeeReference: boom })), { allowed: false, reason: "check failed" });
  // an error in the admin check falls through to the reference check, it does not grant access
  assertEquals((await decide(`${OTHER}/1.png`, deps({ isAdmin: boom }))).allowed, false);
  assertEquals((await decide(`${OTHER}/1.png`, deps({ isAdmin: boom, referenced: [`${OTHER}/1.png`] }))).allowed, true);
});

Deno.test("authorizePaths: only allowed values come back, keyed by the original value", async () => {
  const mine = `${BASE}/public/question-images/${ME}/mine.png`;
  const seen = `${BASE}/sign/question-images/${OTHER}/seen.png?token=t`;
  const hidden = `${BASE}/public/question-images/${OTHER}/hidden.png`;
  const d = deps({ referenced: [`${OTHER}/seen.png`] });
  const out = await authorizePaths([mine, seen, hidden, "../x", 7, null, "https://evil.example.com/a.png"], d);
  assertEquals([...out.entries()], [[mine, `${ME}/mine.png`], [seen, `${OTHER}/seen.png`]]);
});

Deno.test("authorizePaths: checks each distinct path once and the admin check once", async () => {
  let adminCalls = 0;
  const d = deps({ isAdmin: () => { adminCalls++; return Promise.resolve(false); }, referenced: [] });
  await authorizePaths([`${OTHER}/a.png`, `${BASE}/public/question-images/${OTHER}/a.png`, `${OTHER}/b.png`], d);
  assertEquals(d.calls.sort(), [`${OTHER}/a.png`, `${OTHER}/b.png`]);
  assertEquals(adminCalls, 1);
});

Deno.test("authorizePaths: a site admin gets every well-formed path, still not traversal", async () => {
  const out = await authorizePaths([`${OTHER}/a.png`, "../b.png"], deps({ admin: true }));
  assertEquals([...out.keys()], [`${OTHER}/a.png`]);
});
