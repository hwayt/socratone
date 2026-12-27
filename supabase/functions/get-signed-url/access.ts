// Who may get a signed URL for which file. Pure logic, no network: the edge function injects the checks.
//
// Before: get-signed-url signed ANY question-images file for ANY signed-in user, using the service role.
// Now a file is signed only if the caller
//   * owns the folder it is in (<user id>/...: their own uploads), or
//   * is a site admin, or
//   * can already see something that references it (a question, cover, document, their own attempt photos...),
//     decided by the database function can_sign_question_image(), which runs with the caller's privileges.
// Anything else is simply left out of the response, exactly like a file that does not exist.

export const BUCKET = "question-images";
export const MAX_PATHS = 50;

const PUBLIC_MARKER = `/storage/v1/object/public/${BUCKET}/`;
const SIGN_MARKER = `/storage/v1/object/sign/${BUCKET}/`;

/** The object path a stored value points at (a public or signed URL of the bucket, or a bare path); null if unusable. */
export function objectPathFromRef(ref: unknown): string | null {
  if (typeof ref !== "string") return null;
  let value = ref.trim();
  if (!value) return null;
  const pub = value.indexOf(PUBLIC_MARKER);
  const sig = value.indexOf(SIGN_MARKER);
  if (pub >= 0) value = value.slice(pub + PUBLIC_MARKER.length);
  else if (sig >= 0) value = value.slice(sig + SIGN_MARKER.length);
  else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) return null; // some other site's URL, not ours
  value = value.split("?")[0].split("#")[0];
  try {
    value = decodeURIComponent(value);
  } catch {
    return null;
  }
  if (!value || value.length > 500) return null;
  if (value.startsWith("/") || value.includes("//") || value.split("/").some((part) => part === ".." || part === ".")) return null;
  if (value.includes("\0")) return null;
  return value;
}

export interface AccessDeps {
  userId: string;
  /** Site admin? */
  isAdmin: () => Promise<boolean>;
  /** Can the caller see something that references this path? (database function, row level security) */
  canSeeReference: (path: string) => Promise<boolean>;
}

export type Decision = { allowed: true; reason: "own folder" | "admin" | "referenced" } | { allowed: false; reason: string };

/** Decides one path. Any error while checking means "not allowed" (fail closed). */
export async function decide(path: string, deps: AccessDeps): Promise<Decision> {
  const first = path.split("/")[0];
  if (first && first.toLowerCase() === deps.userId.toLowerCase()) return { allowed: true, reason: "own folder" };
  try {
    if (await deps.isAdmin()) return { allowed: true, reason: "admin" };
  } catch {
    // fall through to the reference check
  }
  try {
    if (await deps.canSeeReference(path)) return { allowed: true, reason: "referenced" };
  } catch {
    return { allowed: false, reason: "check failed" };
  }
  return { allowed: false, reason: "not allowed" };
}

/** Maps each requested value to an allowed object path (disallowed or unusable values are omitted). */
export async function authorizePaths(refs: unknown[], deps: AccessDeps): Promise<Map<string, string>> {
  const allowed = new Map<string, string>();
  const cache = new Map<string, Promise<Decision>>();
  // run the checks in parallel, once per distinct path; a site admin check is shared
  let adminResult: Promise<boolean> | null = null;
  const shared: AccessDeps = { ...deps, isAdmin: () => (adminResult ??= deps.isAdmin()) };
  await Promise.all(
    refs.map(async (ref) => {
      if (typeof ref !== "string") return;
      const path = objectPathFromRef(ref);
      if (!path) return;
      let pending = cache.get(path);
      if (!pending) {
        pending = decide(path, shared);
        cache.set(path, pending);
      }
      if ((await pending).allowed) allowed.set(ref, path);
    }),
  );
  return allowed;
}
