import { useNavigate, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Home, ArrowLeft } from "lucide-react";
import { useNavigationBlocker } from "@/contexts/NavigationBlockerContext";
import { useGoBack } from "@/hooks/useGoBack";

export const Layout = ({ children }: { children: React.ReactNode }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { shouldBlock, blockMessage, backFallback } = useNavigationBlocker();
  const goBack = useGoBack(backFallback ?? "/");
  
  // Don't show home button on the home page
  const isHomePage = location.pathname === "/";

  const handleNavigation = (path: string) => {
    if (shouldBlock) {
      const confirmed = window.confirm(blockMessage);
      if (!confirmed) return;
    }
    navigate(path);
  };

  const handleGoBack = () => {
    if (shouldBlock) {
      const confirmed = window.confirm(blockMessage);
      if (!confirmed) return;
    }
    goBack();
  };

  return (
    <div className="min-h-screen">
      {!isHomePage && (
        <div className="fixed top-4 left-4 z-[100] flex gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={() => handleNavigation("/")}
            className="shadow-lg bg-background"
            aria-label="Go to home"
          >
            <Home className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={handleGoBack}
            className="shadow-lg bg-background"
            aria-label="Go back"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </div>
      )}
      {children}
    </div>
  );
};
