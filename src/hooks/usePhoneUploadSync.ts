import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

/** Loads the current attempt's photos into the page and resolves to how many were new. Throws on failure. */
export type PhotoFetch = () => Promise<number>;

const DEFAULT_LINK_MINUTES = 30;

/**
 * Photos sent from a phone (the QR-code link) arrive through the upload-from-phone function, so the
 * page has to look for them. After `startSync(expiresAt)`, `poll` runs every `intervalMs`
 * (failures are logged, not shown):
 *  - paused while the tab is hidden, and run straight away when it becomes visible again;
 *  - stopped when the link expires, when `enabled` turns false (e.g. the attempt is submitted),
 *    when `resetKey` changes (a different attempt), on `stopSync()`, and on unmount.
 * Every interval, timeout and listener is removed in the effect cleanup, so nothing keeps running.
 *
 * `refresh()` runs the same fetch at once for a "Refresh photos" button: `refreshing` is true while it
 * loads, and it tells the student how many new photos arrived, or "No new photos". Pass another
 * fetch to refresh something else with the same feedback (e.g. a different part).
 *
 * (Realtime would be neater, but photo_uploads is not in the supabase_realtime publication.)
 */
export function usePhoneUploadSync(
  poll: PhotoFetch,
  { enabled = true, resetKey, intervalMs = 4000 }: { enabled?: boolean; resetKey?: unknown; intervalMs?: number } = {},
) {
  // When the current phone link expires (ms since epoch); 0 = not syncing
  const [until, setUntil] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const pollRef = useRef(poll);
  pollRef.current = poll;
  // Background checks: a failed one is logged and the next one tries again
  const quietPoll = useRef(() => {
    pollRef.current().catch((e) => console.error("Checking for phone photos failed:", e));
  }).current;

  // A different attempt: the old link no longer applies
  useEffect(() => {
    setUntil(0);
  }, [resetKey]);

  useEffect(() => {
    if (!until || !enabled) return;
    const remaining = until - Date.now();
    if (remaining <= 0) {
      setUntil(0);
      return;
    }

    let intervalId: number | undefined;
    const startInterval = () => {
      if (intervalId === undefined) {
        intervalId = window.setInterval(quietPoll, intervalMs);
      }
    };
    const stopInterval = () => {
      if (intervalId !== undefined) {
        window.clearInterval(intervalId);
        intervalId = undefined;
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        quietPoll(); // catch up at once on photos sent while the tab was hidden
        startInterval();
      } else {
        stopInterval();
      }
    };

    if (document.visibilityState === "visible") startInterval();
    document.addEventListener("visibilitychange", onVisibilityChange);
    const expiryId = window.setTimeout(() => setUntil(0), remaining);

    return () => {
      stopInterval();
      window.clearTimeout(expiryId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [until, enabled, intervalMs, quietPoll]);

  /** Start (or extend) syncing until the phone link expires. */
  const startSync = useCallback((expiresAt?: string | null) => {
    const parsed = expiresAt ? new Date(expiresAt).getTime() : NaN;
    const end = Number.isFinite(parsed) ? parsed : Date.now() + DEFAULT_LINK_MINUTES * 60 * 1000;
    setUntil((prev) => Math.max(prev, end));
  }, []);

  const stopSync = useCallback(() => setUntil(0), []);

  const refresh = useCallback(async (fetchPhotos?: PhotoFetch) => {
    setRefreshing(true);
    try {
      const added = await (fetchPhotos ?? pollRef.current)();
      if (added > 0) toast.success(`${added} new photo${added === 1 ? "" : "s"}`);
      else toast.info("No new photos");
    } catch (e) {
      console.error("Refreshing photos failed:", e);
      toast.error("Couldn't refresh your photos. Please try again.");
    } finally {
      setRefreshing(false);
    }
  }, []);

  return { startSync, stopSync, refresh, refreshing };
}
