import { createContext, useContext, useState, ReactNode } from "react";

interface NavigationBlockerContextType {
  shouldBlock: boolean;
  setShouldBlock: (value: boolean) => void;
  blockMessage: string;
  setBlockMessage: (message: string) => void;
  backFallback: string | null;
  setBackFallback: (path: string | null) => void;
}

const NavigationBlockerContext = createContext<NavigationBlockerContextType | undefined>(undefined);

export const NavigationBlockerProvider = ({ children }: { children: ReactNode }) => {
  const [shouldBlock, setShouldBlock] = useState(false);
  const [blockMessage, setBlockMessage] = useState("");
  const [backFallback, setBackFallback] = useState<string | null>(null);

  return (
    <NavigationBlockerContext.Provider value={{ shouldBlock, setShouldBlock, blockMessage, setBlockMessage, backFallback, setBackFallback }}>
      {children}
    </NavigationBlockerContext.Provider>
  );
};

export const useNavigationBlocker = () => {
  const context = useContext(NavigationBlockerContext);
  if (context === undefined) {
    throw new Error("useNavigationBlocker must be used within a NavigationBlockerProvider");
  }
  return context;
};