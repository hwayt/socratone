import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { MessageCircle, Brain, Target, Lightbulb, AudioLines, ClipboardCheck, ArrowRight, Play } from "lucide-react";
import logo from "@/assets/logo.png";
import { supabase } from "@/integrations/supabase/client";
import { Footer } from "@/components/Footer";
import { ProgressIndicator } from "@/components/landing/ProgressIndicator";
import { GuidedQuestioningSnippet } from "@/components/landing/GuidedQuestioningSnippet";
import { CourseCarousel } from "@/components/landing/CourseCarousel";
import { useScrollReveal } from "@/hooks/useScrollReveal";

// Demo questions - curated selection for visitors to try
const DEMO_QUESTIONS = [
  { id: "00000000-0000-4000-8000-0000000000d1", title: "Why is the sky blue?", topic: "Science" },
  { id: "00000000-0000-4000-8000-0000000000d2", title: "Splitting a bill", topic: "Mathematics" },
  { id: "00000000-0000-4000-8000-0000000000d3", title: "Should cities ban cars?", topic: "Discussion" },
];

const Index = () => {
  const navigate = useNavigate();
  const [gridOpacity, setGridOpacity] = useState(0.5);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        // Replace, so going back from the dashboard doesn't land here and bounce straight back
        navigate("/dashboard", { replace: true });
      }
    });
  }, [navigate]);

  // Scroll-based grid fade
  useEffect(() => {
    const handleScroll = () => {
      const scrollY = window.scrollY;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const scrollPercent = scrollY / maxScroll;
      // Fade between 0.5 and 0.3 based on scroll
      const newOpacity = 0.5 - (scrollPercent * 0.2);
      setGridOpacity(Math.max(0.3, newOpacity));
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <div className="min-h-screen bg-background relative overflow-hidden">
      {/* Subtle grid pattern background with scroll fade */}
      <div 
        className="fixed inset-0 bg-grid-pattern-fade pointer-events-none transition-opacity duration-300" 
        style={{ opacity: gridOpacity }}
      />
      
      {/* Noise texture */}
      <div className="fixed inset-0 bg-noise pointer-events-none" />
      
      {/* Gradient Mesh Background - very subtle */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div 
          className="absolute top-0 -left-1/4 w-[400px] h-[400px] rounded-full opacity-20 blur-3xl"
          style={{ background: 'hsl(var(--mesh-1))' }}
        />
        <div 
          className="absolute top-1/3 -right-1/4 w-[300px] h-[300px] rounded-full opacity-15 blur-3xl"
          style={{ background: 'hsl(var(--mesh-2))' }}
        />
      </div>

      {/* Progress Indicator */}
      <ProgressIndicator />
      
      {/* Guided Questioning Snippet */}
      <GuidedQuestioningSnippet />

      {/* Content */}
      <div className="relative z-10">
        {/* Navigation */}
        <nav className="container mx-auto px-6 py-5 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <img src={logo} alt="Socratone" className="h-10 w-10" />
            <span className="text-xl font-bold text-foreground tracking-tight">Socratone</span>
          </Link>
          <div className="flex items-center gap-3">
            <Button 
              variant="ghost" 
              className="text-muted-foreground hover:text-foreground text-sm"
              asChild
            >
              <a href="#try-demo">Try a Demo</a>
            </Button>
            <Button asChild size="sm">
              <Link to="/auth?src=landing">Sign in</Link>
            </Button>
          </div>
        </nav>

        {/* Hero Section */}
        <section id="hero" className="container mx-auto px-6 pt-12 pb-14">
          <div className="max-w-3xl mx-auto text-center">
            {/* Dialogue visual cue with animation */}
            <div className="flex justify-center gap-4 mb-6">
              <div className="flex items-center gap-3" style={{ color: 'hsl(var(--academic-muted))' }}>
                <MessageCircle className="h-6 w-6 animate-pulse-gentle" strokeWidth={1.5} />
                <div className="h-px w-8 bg-current opacity-40" />
                <AudioLines className="h-7 w-7 animate-wave-flow" strokeWidth={1.5} />
                <div className="h-px w-8 bg-current opacity-40" />
                <MessageCircle className="h-6 w-6 animate-pulse-gentle" strokeWidth={1.5} style={{ animationDelay: '1.5s' }} />
              </div>
            </div>
            
            <h1 className="text-5xl md:text-6xl lg:text-7xl font-bold tracking-tight text-primary mb-3">
              Socratone
            </h1>
            
            <p className="text-xl md:text-2xl text-foreground font-medium mb-2">
              Where reasoning is the lesson
            </p>
            
            <p className="text-base md:text-lg text-muted-foreground mb-8 max-w-lg mx-auto leading-relaxed">
              Live AI tutoring that develops thinking through guided questioning.
            </p>
            
            <div className="flex gap-3 justify-center flex-wrap">
              <Button 
                size="lg" 
                className="text-sm px-6 h-11 transition-all duration-300 hover:scale-105 hover:shadow-lg"
                asChild
              >
                <a href="#try-demo">Try a Demo</a>
              </Button>
              <Button size="lg" variant="outline" asChild className="text-sm px-6 h-11 transition-all duration-300 hover:scale-105 hover:shadow-lg">
                <Link to="/how-it-works">See how it works</Link>
              </Button>
            </div>
          </div>
        </section>

        {/* Why It Works */}
        <section id="why" className="py-12" style={{ background: 'hsl(var(--section-alt))' }}>
          <div className="container mx-auto px-6">
            <SectionHeader title="Why it works" />
            <StaggeredCards className="grid md:grid-cols-3 gap-5 max-w-4xl mx-auto">
              <WhyCard
                title="Learning through explanation"
                description="Understanding deepens when ideas are articulated, tested, and refined in real time."
              />
              <WhyCard
                title="Guided questioning"
                description="The tutor responds to what the student says, pushing reasoning further with targeted follow-ups."
              />
              <WhyCard
                title="Cumulative progress"
                description="Each session builds on past attempts, focusing practice where improvement matters most."
              />
            </StaggeredCards>
          </div>
        </section>

        {/* How It Works */}
        <section id="how" className="py-12 bg-background">
          <div className="container mx-auto px-6">
            <SectionHeader title="How it works" />
            <StaggeredCards className="grid md:grid-cols-3 gap-8 max-w-4xl mx-auto">
              <HowStep
                icon={Lightbulb}
                step="01"
                title="Expert questions"
                description="Structured prompts with hints, pitfalls, and follow-ups."
              />
              <HowStep
                icon={AudioLines}
                step="02"
                title="Live dialogue"
                description="Students explain their reasoning aloud and respond to increasingly precise questions."
              />
              <HowStep
                icon={ClipboardCheck}
                step="03"
                title="Focused feedback"
                description="Clear takeaways after every session, with guidance on what to improve next."
              />
            </StaggeredCards>
          </div>
        </section>

        {/* Who It Is For */}
        <section id="who" className="py-12" style={{ background: 'hsl(var(--section-alt))' }}>
          <div className="container mx-auto px-6">
            <SectionHeader title="Who it is for" />
            <StaggeredCards className="grid md:grid-cols-2 gap-4 max-w-2xl mx-auto">
              <WhoCard
                icon={Brain}
                title="Thinkers, not memorisers"
                description="For subjects where reasoning and explanation matter."
              />
              <WhoCard
                icon={Target}
                title="Serious practice"
                description="For students who want guided struggle, not shortcuts."
              />
            </StaggeredCards>
          </div>
        </section>

        {/* Featured Courses */}
        <section id="courses" className="py-12 bg-background">
          <div className="container mx-auto px-6">
            <SectionHeader title="Explore courses" />
            <SectionReveal>
              <CourseCarousel />
            </SectionReveal>
          </div>
        </section>

        {/* What a Session Feels Like - Reflective moment */}
        <section id="session" className="py-16 bg-background">
          <div className="container mx-auto px-6">
            <SectionReveal>
              <div className="max-w-md mx-auto text-center">
                <div className="flex justify-center mb-6">
                  <div className="section-header-rule animate-rule">
                    <h2 className="section-title header-underline visible">
                      What a session feels like
                    </h2>
                  </div>
                </div>
                <div className="space-y-3 text-base md:text-lg text-foreground/80 leading-relaxed">
                  <p>You articulate an idea.</p>
                  <p>Gaps and errors appear.</p>
                  <p>Questions and hints follow your thinking.</p>
                  <p>Understanding improves.</p>
                </div>
                <p className="mt-8 text-muted-foreground text-sm italic">
                  That is the lesson.
                </p>
              </div>
            </SectionReveal>
          </div>
        </section>

        {/* Try Demo Section */}
        <section id="try-demo" className="py-14" style={{ background: 'hsl(var(--section-alt))' }}>
          <div className="container mx-auto px-6">
            <SectionHeader title="Try a demo" />
            <p className="text-center text-muted-foreground text-sm mb-6 max-w-lg mx-auto">
              Experience a live tutoring session. Pick a question below to start.
            </p>
            <StaggeredCards className="grid md:grid-cols-2 lg:grid-cols-4 gap-4 max-w-4xl mx-auto">
              {DEMO_QUESTIONS.map((q) => (
                <DemoQuestionCard key={q.id} {...q} />
              ))}
            </StaggeredCards>
          </div>
        </section>

        {/* Final CTA */}
        <section id="cta" className="py-14 bg-background">
          <div className="container mx-auto px-6">
            <SectionReveal>
              <div className="max-w-2xl mx-auto text-center">
                <h2 className="text-2xl md:text-3xl font-semibold text-foreground mb-2 tracking-tight">
                  Start thinking out loud
                </h2>
                <p className="text-muted-foreground text-sm mb-6">
                  No lectures. No passive study. Just guided conversation.
                </p>
                <Button 
                  size="lg" 
                  className="text-sm px-8 h-11 gap-2 group"
                  asChild
                >
                  <Link to="/auth?src=landing">
                    Get Started
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </Link>
                </Button>
              </div>
            </SectionReveal>
          </div>
        </section>

        <Footer />
      </div>
    </div>
  );
};

// Section header with anchored rule - academic styling
function SectionHeader({ title }: { title: string }) {
  const [ref, isVisible] = useScrollReveal<HTMLDivElement>();
  
  return (
    <div ref={ref} className={`scroll-reveal ${isVisible ? 'visible' : ''} flex justify-center mb-5`}>
      <div className={`section-header-rule ${isVisible ? 'animate-rule' : ''}`}>
        <h2 className={`section-title header-underline ${isVisible ? 'visible' : ''}`}>
          {title}
        </h2>
      </div>
    </div>
  );
}

// Scroll reveal wrapper for section headings
function SectionReveal({ children }: { children: React.ReactNode }) {
  const [ref, isVisible] = useScrollReveal<HTMLDivElement>();
  
  return (
    <div ref={ref} className={`scroll-reveal ${isVisible ? 'visible' : ''}`}>
      {children}
    </div>
  );
}

// Staggered animation wrapper for cards
function StaggeredCards({ children, className }: { children: React.ReactNode; className?: string }) {
  const [ref, isVisible] = useScrollReveal<HTMLDivElement>();
  
  return (
    <div ref={ref} className={`stagger-children ${isVisible ? 'visible' : ''} ${className || ''}`}>
      {children}
    </div>
  );
}

interface WhyCardProps {
  title: string;
  description: string;
}

const WhyCard = ({ title, description }: WhyCardProps) => (
  <div className="text-center md:text-left p-4 rounded-lg bg-card/60 border border-border/30">
    <h3 className="text-sm font-medium text-foreground mb-1.5">{title}</h3>
    <p className="text-sm text-muted-foreground leading-relaxed">{description}</p>
  </div>
);

interface HowStepProps {
  icon: React.ElementType;
  step: string;
  title: string;
  description: string;
}

const HowStep = ({ icon: Icon, step, title, description }: HowStepProps) => {
  const [ref, isVisible] = useScrollReveal<HTMLDivElement>();
  
  return (
    <div ref={ref} className="text-center">
      <div className={`inline-flex items-center justify-center w-10 h-10 rounded-full bg-muted mb-2.5 icon-reveal ${isVisible ? 'visible' : ''}`}>
        <Icon className="h-4 w-4 text-foreground" />
      </div>
      <p className="text-[10px] text-muted-foreground mb-1 font-mono tracking-wider">{step}</p>
      <h3 className="text-sm font-medium text-foreground mb-1">{title}</h3>
      <p className="text-sm text-muted-foreground leading-relaxed">{description}</p>
    </div>
  );
};

interface WhoCardProps {
  icon: React.ElementType;
  title: string;
  description: string;
}

const WhoCard = ({ icon: Icon, title, description }: WhoCardProps) => {
  const [ref, isVisible] = useScrollReveal<HTMLDivElement>();
  
  return (
    <div ref={ref} className="p-4 rounded-lg border border-border/50 bg-card/80">
      <div className={`icon-reveal ${isVisible ? 'visible' : ''}`}>
        <Icon className="h-4 w-4 text-foreground mb-2" />
      </div>
      <h3 className="text-sm font-medium text-foreground mb-1">{title}</h3>
      <p className="text-sm text-muted-foreground">{description}</p>
    </div>
  );
};

interface DemoQuestionCardProps {
  id: string;
  title: string;
  topic: string;
}

const DemoQuestionCard = ({ id, title, topic }: DemoQuestionCardProps) => {
  const [ref, isVisible] = useScrollReveal<HTMLDivElement>();
  
  return (
    <Link to={`/demo?question=${id}`}>
      <Card 
        ref={ref}
        className="group p-4 rounded-lg border border-border/50 bg-card/80 hover:border-primary/50 hover:shadow-md transition-all cursor-pointer h-full"
      >
        <CardContent className="p-0">
          <div className={`icon-reveal ${isVisible ? 'visible' : ''} flex items-center justify-center mb-3`}>
            <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
              <Play className="h-3.5 w-3.5 text-primary" />
            </div>
          </div>
          <h3 className="text-sm font-medium text-foreground mb-1 text-center line-clamp-2">{title}</h3>
          <p className="text-xs text-muted-foreground text-center">{topic}</p>
        </CardContent>
      </Card>
    </Link>
  );
};

export default Index;