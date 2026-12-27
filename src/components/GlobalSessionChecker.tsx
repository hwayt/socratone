import { useGlobalSessionCheck } from "@/hooks/useGlobalSessionCheck";

/**
 * Component that runs the global session check.
 * Place this at the app root inside the Router to enable
 * automatic logout when session is invalidated.
 */
export function GlobalSessionChecker() {
  useGlobalSessionCheck();
  return null;
}
