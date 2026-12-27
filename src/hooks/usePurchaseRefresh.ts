import { useEffect, useRef } from "react";

// Checkout opens in a new tab, so the tab the student started from needs telling when it succeeds.
const CHANNEL_NAME = "socratone-purchases";

/** Tells every other open tab that this course was just purchased. */
export function announcePurchase(courseId: string) {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(CHANNEL_NAME);
  channel.postMessage(courseId);
  channel.close();
}

/** Runs onPurchased when another tab announces a purchase. With no courseId, for any course. */
export function usePurchaseRefresh(courseId: string | undefined, onPurchased: () => void) {
  const latestCallback = useRef(onPurchased);
  latestCallback.current = onPurchased;

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event) => {
      if (!courseId || event.data === courseId) latestCallback.current();
    };
    return () => channel.close();
  }, [courseId]);
}
