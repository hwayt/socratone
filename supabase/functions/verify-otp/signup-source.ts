// Where a new account came from, from the ?src= the sign-up page was opened with.
// Must match profiles_signup_source_check and handle_new_user (migration 20261106050000).
export const SIGNUP_SOURCES = ["demo", "landing", "course", "invite", "other"] as const;
export type SignupSource = (typeof SIGNUP_SOURCES)[number];

/** A whitelisted source, or undefined (stored as 'unknown'). */
export function normalizeSignupSource(value: unknown): SignupSource | undefined {
  if (typeof value !== "string") return undefined;
  const v = value.trim().toLowerCase();
  return (SIGNUP_SOURCES as readonly string[]).includes(v) ? (v as SignupSource) : undefined;
}
