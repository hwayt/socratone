import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import logo from "@/assets/logo.png";
import { Footer } from "@/components/Footer";
import { useScrollReveal } from "@/hooks/useScrollReveal";

const HowItWorks = () => {
  return (
    <div className="min-h-screen bg-background relative overflow-hidden">
      {/* Subtle grid pattern background */}
      <div className="fixed inset-0 bg-grid-pattern-fade pointer-events-none opacity-40" />
      
      {/* Noise texture */}
      <div className="fixed inset-0 bg-noise pointer-events-none" />

      {/* Content */}
      <div className="relative z-10">
        {/* Navigation */}
        <nav className="container mx-auto px-6 py-5 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3 pl-24">
            <img src={logo} alt="Socratone" className="h-8 w-8" />
            <span className="text-xl font-bold text-foreground tracking-tight">Socratone</span>
          </Link>
          <div className="flex items-center gap-3">
            <Button 
              variant="ghost" 
              className="text-muted-foreground hover:text-foreground text-sm"
              asChild
            >
              <Link to="/#try-demo">Try a Demo</Link>
            </Button>
            <Button asChild size="sm">
              <Link to="/auth?src=landing">Sign in</Link>
            </Button>
          </div>
        </nav>

        {/* Main Content with margin layout */}
        <main className="container mx-auto px-6 py-12">
          {/* Two-column layout wrapper for larger screens */}
          <div className="max-w-2xl mx-auto text-center">
            <SectionReveal>
              {/* Page Title - full width on mobile, centered on larger screens */}
              <div className="mb-12">
                <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-foreground mb-4">
                  How it works
                </h1>
                <div className="space-y-4 text-base text-foreground/80 leading-relaxed">
                  <p>
                    This platform helps you improve reasoning by guiding you through live, spoken explanations.
                  </p>
                  <p>
                    Learning happens through questioning, correction, and refinement, not lectures or pre-written answers.
                  </p>
                </div>
              </div>
            </SectionReveal>

            {/* The Core Loop */}
            <SectionReveal>
              <section className="mb-12">
                <div className="section-header-rule animate-rule mb-6">
                  <h2 className="section-title header-underline visible">
                    The core loop
                  </h2>
                </div>

                <div className="space-y-8 text-left">
                  <div>
                    <h3 className="text-lg font-semibold text-foreground mb-2">1. You explain your thinking</h3>
                    <div className="space-y-2 text-base text-foreground/80 leading-relaxed">
                      <p>You are given a question and asked to talk through your reasoning out loud.</p>
                      <p>The focus is on how you think, not just what you conclude.</p>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-lg font-semibold text-foreground mb-2">2. The tutor listens and responds</h3>
                    <div className="space-y-2 text-base text-foreground/80 leading-relaxed">
                      <p>The tutor follows what you say in real time.</p>
                      <p>It asks sharper questions, points out gaps or errors, and offers hints only when needed.</p>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-lg font-semibold text-foreground mb-2">3. You refine your answer</h3>
                    <div className="space-y-2 text-base text-foreground/80 leading-relaxed">
                      <p>You correct mistakes, clarify ideas, and strengthen your reasoning as the dialogue continues.</p>
                      <p>Progress comes from responding to feedback, not being shown solutions.</p>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-lg font-semibold text-foreground mb-2">4. You leave with feedback</h3>
                    <p className="text-base text-foreground/80 leading-relaxed">
                      After each session, you receive structured feedback highlighting what worked, what didn't, and what to practise next.
                    </p>
                  </div>
                </div>
              </section>
            </SectionReveal>

            {/* How the Questioning Works */}
            <SectionReveal>
              <section className="mb-12">
                <div className="section-header-rule animate-rule mb-6">
                  <h2 className="section-title header-underline visible">
                    How the questioning works
                  </h2>
                </div>

                <p className="text-base text-foreground/80 leading-relaxed mb-4">
                  The questioning is adaptive and deliberate.
                </p>

                <ul className="space-y-2 text-base text-foreground/80 leading-relaxed list-disc list-inside text-left">
                  <li>Questions respond directly to what you have said</li>
                  <li>Follow-ups target reasoning errors, not surface mistakes</li>
                  <li>Hints appear gradually, rather than giving answers immediately</li>
                </ul>

                <p className="text-base text-foreground/80 leading-relaxed mt-4">
                  The goal is to guide you forward while keeping the thinking yours.
                </p>
              </section>
            </SectionReveal>

            {/* A Short Example */}
            <SectionReveal>
              <section className="mb-12">
                <div className="section-header-rule animate-rule mb-6">
                  <h2 className="section-title header-underline visible">
                    A short example
                  </h2>
                </div>

                <p className="text-sm text-muted-foreground mb-4 italic">
                  Illustrative only — not interactive
                </p>

                <div className="space-y-4 p-5 rounded-lg border border-border/50 bg-card/40 text-left">
                  <DialogueCard speaker="Tutor">
                    You have found a stationary point. How do you classify it?
                  </DialogueCard>

                  <p className="text-base text-foreground/70 italic pl-4">
                    You explain your approach...
                  </p>

                  <DialogueCard speaker="Tutor">
                    What condition do you need to check to determine whether this is a maximum or a minimum?
                  </DialogueCard>

                  <div className="pl-4 border-l-2 ml-4" style={{ borderColor: 'hsl(var(--academic-rule))' }}>
                    <p className="text-xs font-medium uppercase tracking-wider mb-1" style={{ color: 'hsl(var(--academic-muted))' }}>
                      Hint
                    </p>
                    <p className="text-base text-foreground/75 italic">
                      Make sure you check the second derivative.
                    </p>
                  </div>
                </div>

                <p className="text-base text-foreground/80 leading-relaxed mt-6 pt-4 border-t border-border/30">
                  This is what a session feels like in practice.
                </p>
              </section>
            </SectionReveal>

            {/* What This Is Not */}
            <SectionReveal>
              <section className="mb-12">
                <div className="section-header-rule animate-rule mb-6">
                  <h2 className="section-title header-underline visible">
                    What this is not
                  </h2>
                </div>

                <ul className="space-y-2 text-base text-foreground/80 leading-relaxed list-disc list-inside text-left">
                  <li>It does not deliver lectures or videos</li>
                  <li>It does not give instant answers</li>
                  <li>It does not mark responses right or wrong without explanation</li>
                </ul>

                <p className="text-base text-foreground/80 leading-relaxed mt-4">
                  Learning comes from guided struggle, not shortcuts.
                </p>
              </section>
            </SectionReveal>

            {/* What You Need as a Student */}
            <SectionReveal>
              <section className="mb-12">
                <div className="section-header-rule animate-rule mb-6">
                  <h2 className="section-title header-underline visible">
                    What you need as a student
                  </h2>
                </div>

                <p className="text-base text-foreground/80 leading-relaxed mb-4">
                  To get the most out of a session, you should be willing to:
                </p>

                <ul className="space-y-2 text-base text-foreground/80 leading-relaxed list-disc list-inside text-left">
                  <li>Explain ideas aloud, even when unsure</li>
                  <li>Make mistakes and correct them</li>
                  <li>Think carefully rather than rush to conclusions</li>
                </ul>

                <p className="text-base text-foreground/80 leading-relaxed mt-4">
                  This is practice for reasoning, not recall.
                </p>
              </section>
            </SectionReveal>

            {/* Where This Approach Comes From */}
            <SectionReveal>
              <section className="mb-12">
                <div className="section-header-rule animate-rule mb-6">
                  <h2 className="section-title header-underline visible">
                    Where this approach comes from
                  </h2>
                </div>

                <div className="space-y-4 text-base text-foreground/80 leading-relaxed">
                  <p>
                    This style of learning mirrors how teaching works in small-group tutorials at Oxford and Cambridge.
                    Students are expected to explain their thinking aloud, respond to probing questions, and refine their ideas in real time.
                  </p>
                  <p>
                    The emphasis is not on arriving at answers quickly, but on developing clear, defensible reasoning.
                  </p>
                  <p>
                    This platform applies the same principles in a structured, scalable way.
                  </p>
                </div>
              </section>
            </SectionReveal>

            {/* CTA */}
            <SectionReveal>
              <section className="text-center py-8">
                <div className="section-header-rule animate-rule mb-6 flex justify-center">
                  <h2 className="section-title header-underline visible">
                    Ready to try it?
                  </h2>
                </div>
                <Button 
                  size="lg" 
                  className="text-sm px-8 h-11 gap-2 group"
                  asChild
                >
                  <Link to="/#try-demo">
                    Try a Demo
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </Link>
                </Button>
              </section>
            </SectionReveal>
          </div>
        </main>

        <Footer />
      </div>
    </div>
  );
};

// Scroll reveal wrapper
function SectionReveal({ children }: { children: React.ReactNode }) {
  const [ref, isVisible] = useScrollReveal<HTMLDivElement>();
  
  return (
    <div ref={ref} className={`scroll-reveal ${isVisible ? 'visible' : ''}`}>
      {children}
    </div>
  );
}


// Dialogue card for inline examples
function DialogueCard({ speaker, children }: { speaker: string; children: React.ReactNode }) {
  return (
    <div className="p-4 rounded-lg border border-border/50 bg-card/80">
      <p className="text-xs font-medium uppercase tracking-wider mb-2" style={{ color: 'hsl(var(--academic-muted))' }}>
        {speaker}
      </p>
      <p className="text-base text-foreground/90 leading-relaxed">
        {children}
      </p>
    </div>
  );
}

export default HowItWorks;
