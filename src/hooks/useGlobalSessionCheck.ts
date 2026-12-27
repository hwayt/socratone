import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";

const SESSION_TOKEN_KEY = "socratone_session_token";
const CHECK_INTERVAL_MS = 30000; // Check every 30 seconds

/**
 * Hook that periodically checks if the session is still valid.
 * If the session has been invalidated (e.g., user logged in on another device),
 * this hook will log them out and redirect to auth.
 */
export function useGlobalSessionCheck() {
  const navigate = useNavigate();
  const lastCheckRef = useRef<number>(0);
  const isCheckingRef = useRef(false);

  useEffect(() => {
    const checkSession = async () => {
      // Prevent concurrent checks
      if (isCheckingRef.current) return;
      
      const sessionToken = localStorage.getItem(SESSION_TOKEN_KEY);
      if (!sessionToken) return; // No session to check

      const { data: authSession } = await supabase.auth.getSession();
      if (!authSession?.session) return; // Not logged in

      isCheckingRef.current = true;

      try {
        const response = await supabase.functions.invoke("verify-otp-session", {
          body: { sessionToken },
        });

        if (response.error) {
          console.error("Session check error:", response.error);
          return;
        }

        const { valid, requiresReauth } = response.data;

        if (!valid || requiresReauth) {
          // Session was invalidated (likely due to login on another device)
          localStorage.removeItem(SESSION_TOKEN_KEY);
          await supabase.auth.signOut();
          toast.error("You've been signed out because you logged in on another device.");
          navigate("/auth");
        }
      } catch (error) {
        console.error("Session check failed:", error);
      } finally {
        isCheckingRef.current = false;
        lastCheckRef.current = Date.now();
      }
    };

    // Check immediately on mount
    checkSession();

    // Set up interval for periodic checks
    const interval = setInterval(() => {
      // Only check if enough time has passed
      if (Date.now() - lastCheckRef.current >= CHECK_INTERVAL_MS) {
        checkSession();
      }
    }, CHECK_INTERVAL_MS);

    // Also check when the window regains focus (user switches back to tab)
    const handleFocus = () => {
      if (Date.now() - lastCheckRef.current >= 5000) { // At least 5 seconds since last check
        checkSession();
      }
    };

    window.addEventListener("focus", handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
    };
  }, [navigate]);
}
