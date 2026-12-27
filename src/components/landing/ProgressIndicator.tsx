import { useActiveSection } from '@/hooks/useScrollReveal';

const sections = [
  { id: 'hero', label: 'Home' },
  { id: 'why', label: 'Why' },
  { id: 'how', label: 'How' },
  { id: 'who', label: 'Who' },
  { id: 'session', label: 'Session' },
  { id: 'cta', label: 'Start' },
];

export function ProgressIndicator() {
  const activeSection = useActiveSection(sections.map((s) => s.id));

  return (
    <div className="fixed left-6 top-1/2 -translate-y-1/2 z-50 hidden lg:flex flex-col items-center gap-0">
      {/* Vertical line - academic accent */}
      <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-px" style={{ background: 'hsl(var(--academic-rule))' }} />
      
      {sections.map((section, index) => {
        const isActive = activeSection === section.id;
        const isPast = sections.findIndex((s) => s.id === activeSection) > index;
        
        return (
          <a
            key={section.id}
            href={`#${section.id}`}
            className="relative group py-3"
            aria-label={`Jump to ${section.label}`}
          >
            <div
              className={`w-2 h-2 rounded-full transition-all duration-300 ${
                isActive
                  ? 'scale-150 progress-dot-active'
                  : ''
              }`}
              style={{
                background: isActive 
                  ? 'hsl(var(--academic))' 
                  : isPast 
                    ? 'hsl(var(--academic-muted))' 
                    : 'hsl(var(--academic-rule))'
              }}
            />
            
            {/* Tooltip */}
            <span className="absolute left-6 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity text-xs whitespace-nowrap pointer-events-none" style={{ color: 'hsl(var(--academic-muted))' }}>
              {section.label}
            </span>
          </a>
        );
      })}
    </div>
  );
}