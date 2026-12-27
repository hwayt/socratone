import { useActiveSection } from '@/hooks/useScrollReveal';
import { useState, useEffect, useRef } from 'react';

interface SnippetContent {
  tutor: string;
  hint?: string;
}

const snippetsBySection: Record<string, SnippetContent> = {
  hero: {
    tutor: 'You have stated the result. Can you explain why it follows from the previous step?',
  },
  why: {
    tutor: 'That argument depends on an assumption. Which one are you using here?',
  },
  how: {
    tutor: 'You have found a stationary point. How do you classify it?',
    hint: 'Make sure you check the second derivative.',
  },
  session: {
    tutor: 'If that assumption were relaxed, would the conclusion still hold?',
  },
};

const sectionOrder = ['hero', 'why', 'how', 'who', 'session', 'cta'];

export function GuidedQuestioningSnippet() {
  const activeSection = useActiveSection(sectionOrder);
  const [currentContent, setCurrentContent] = useState<SnippetContent | null>(snippetsBySection.hero);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const lockTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (!activeSection) return;
    
    const newContent = snippetsBySection[activeSection];
    if (!newContent) {
      if (currentContent) {
        setIsTransitioning(true);
        setTimeout(() => {
          setCurrentContent(null);
          setIsTransitioning(false);
        }, 300);
      }
      return;
    }
    
    if (newContent.tutor !== currentContent?.tutor) {
      // Lock briefly before transitioning
      setIsLocked(true);
      if (lockTimeoutRef.current) clearTimeout(lockTimeoutRef.current);
      
      lockTimeoutRef.current = setTimeout(() => {
        setIsTransitioning(true);
        setTimeout(() => {
          setCurrentContent(newContent);
          setIsTransitioning(false);
          setIsLocked(false);
        }, 250);
      }, 400);
    }
    
    return () => {
      if (lockTimeoutRef.current) clearTimeout(lockTimeoutRef.current);
    };
  }, [activeSection, currentContent]);

  if (!currentContent && !isTransitioning) return null;

  return (
    <div className="fixed right-3 top-1/2 -translate-y-1/2 z-40 hidden xl:block w-48 pointer-events-none">
      <div
        className={`transition-all duration-300 ${
          isTransitioning ? 'opacity-0 translate-x-3' : 'opacity-100 translate-x-0'
        } ${isLocked ? 'scale-[1.01]' : 'scale-100'}`}
      >
        {/* Accent line */}
        <div className="absolute left-0 top-4 bottom-4 w-0.5" style={{ background: 'hsl(var(--academic-muted))' }} />
        
        <div className="bg-card/98 backdrop-blur-sm border rounded-lg p-6 pl-6 shadow-sm ml-3" style={{ borderColor: 'hsl(var(--academic-rule))' }}>
          {/* Left accent bar */}
          <div className="absolute left-4 top-6 bottom-6 w-0.5 rounded-full" style={{ background: 'hsl(var(--academic-muted) / 0.4)' }} />
          
          <p className="text-[10px] uppercase tracking-widest font-medium mb-3 flex items-center gap-2 pl-2" style={{ color: 'hsl(var(--academic-muted))' }}>
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'hsl(var(--academic))' }} />
            Tutor
          </p>
          <p className="text-sm text-foreground leading-relaxed font-medium pl-2">
            {currentContent?.tutor}
          </p>
          
          {currentContent?.hint && (
            <div className="mt-4 pt-4 pl-2" style={{ borderTop: '1px solid hsl(var(--academic-rule) / 0.5)' }}>
              <p className="text-[10px] uppercase tracking-widest text-accent font-medium mb-2 flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-accent/80" />
                Hint
              </p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {currentContent.hint}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}