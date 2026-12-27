import { useCallback, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useNavigationBlocker } from "@/contexts/NavigationBlockerContext";

/**
 * Goes back one page. If this is the first page opened in the tab (a shared link, or the return
 * from Stripe), there's no page in the app to go back to, so it goes to `fallback` instead.
 */
export function useGoBack(fallback: string) {
  const navigate = useNavigate();
  const { key } = useLocation();

  return useCallback(() => {
    if (key === "default") {
      navigate(fallback, { replace: true });
    } else {
      navigate(-1);
    }
  }, [navigate, key, fallback]);
}

/** Sets where the fixed Back button goes while this page is open, if there's no page to go back to. */
export function useBackFallback(path: string) {
  const { setBackFallback } = useNavigationBlocker();

  useEffect(() => {
    setBackFallback(path);
    return () => setBackFallback(null);
  }, [path, setBackFallback]);
}
