import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import { Footer } from "@/components/Footer";
import logo from "@/assets/logo.png";

// Set to true to show the "not written yet" banner again.
const PLACEHOLDER_BANNER = false;

const LAST_UPDATED = "6 November 2026";

const Email = () => (
  <a className="underline" href="mailto:privacy@example.com">privacy@example.com</a>
);

const SECTIONS: { heading: string; body: ReactNode }[] = [
  {
    heading: "Who we are",
    body: (
      <p>
        Socratone (example.com) is run by [Operator name], a sole trader. The operator is the "data controller"
        for your personal data. Contact: <Email />
      </p>
    ),
  },
  {
    heading: "What we collect",
    body: (
      <ul>
        <li><strong>Account details:</strong> your email address and name.</li>
        <li>
          <strong>Practice data:</strong> transcripts of your voice practice sessions, any typed answers, photos of
          written working you upload, your ratings and comments, and the AI feedback and scores generated for your
          answers.
        </li>
        <li>
          <strong>Optional "About you" answers:</strong> target university, subject, school type, year group, how
          confident you feel about interviews, and later, whether you received an offer. These are all optional and
          include "Prefer not to say".
        </li>
        <li><strong>How you found us:</strong> for example, whether you signed up from our demo page.</li>
        <li><strong>Technical data:</strong> IP address and browser type when you log in, used for security.</li>
        <li><strong>Payments:</strong> handled by Stripe. We see your subscription status, never your card details.</li>
      </ul>
    ),
  },
  {
    heading: "Why we use it",
    body: (
      <ul>
        <li>
          To provide the service: running practice sessions, giving feedback, and managing your account and
          subscription. This is necessary to provide the service you signed up for.
        </li>
        <li>To keep the service secure and prevent abuse. This is in our legitimate interests.</li>
        <li>
          To improve Socratone and to report how it is used, for example in funding or grant applications. We only
          ever report anonymised, aggregated figures, such as "200 students practised 1,600 questions". Small groups
          are suppressed so no individual can be identified. This is in our legitimate interests.
        </li>
        <li>
          Optional survey answers are used only in anonymised, aggregated form. Comments are quoted only if you tick
          the box allowing it, and are never attributed to you by name.
        </li>
      </ul>
    ),
  },
  {
    heading: "AI and your data",
    body: (
      <p>
        Voice sessions and feedback are powered by AI providers (OpenAI, xAI and Anthropic). Your speech, typed answers
        and photos of your work are sent to them to run sessions and generate feedback and scores. We do not keep
        recordings of your voice. We do not use your data to train AI models, and these
        providers do not use API data for training by default. We do not sell your data or use it for advertising.
      </p>
    ),
  },
  {
    heading: "Who we share it with",
    body: (
      <p>
        We use trusted service providers to run Socratone: Supabase (database), Cloudflare (website hosting), OpenAI,
        xAI and Anthropic (AI voice and feedback), Stripe (payments) and Resend (email). Some are based in the USA. Where data leaves the UK, it
        is protected by approved safeguards, such as the UK International Data Transfer Addendum or the UK–US Data
        Bridge.
      </p>
    ),
  },
  {
    heading: "How long we keep it",
    body: (
      <ul>
        <li>Login IP addresses and browser details: 90 days.</li>
        <li>One-time login codes: 7 days.</li>
        <li>Your account and practice data: for as long as your account is active. Ask us to delete it at any time.</li>
        <li>Anonymised, aggregated statistics may be kept indefinitely, as they do not identify anyone.</li>
      </ul>
    ),
  },
  {
    heading: "Cookies",
    body: <p>We use only what is needed to keep you logged in. No advertising or tracking cookies.</p>,
  },
  {
    heading: "Age",
    body: (
      <p>
        Socratone is designed for sixth-form students preparing for university interviews. If you are under 16, please
        ask a parent or guardian before signing up.
      </p>
    ),
  },
  {
    heading: "Your rights",
    body: (
      <p>
        You can ask to see, correct, delete or download your data, object to or restrict how we use it, and withdraw
        consent for optional surveys at any time. Email <Email /> and we will respond within one month. You can also
        complain to the Information Commissioner's Office (
        <a className="underline" href="https://ico.org.uk" target="_blank" rel="noopener noreferrer">ico.org.uk</a>).
      </p>
    ),
  },
  {
    heading: "Changes",
    body: (
      <p>If this notice changes, we will update the date above and tell you about any significant changes.</p>
    ),
  },
];

const Privacy = () => (
  <div className="min-h-screen flex flex-col">
    <main className="flex-1 container max-w-3xl py-10 space-y-8">
      <Link to="/" className="inline-flex items-center gap-2">
        <img src={logo} alt="Socratone" className="h-8 w-8" />
        <span className="font-semibold">Socratone</span>
      </Link>

      <div className="space-y-1">
        <h1 className="text-3xl font-bold">Privacy Notice</h1>
        <p className="text-sm text-muted-foreground">Last updated: {LAST_UPDATED}</p>
      </div>

      {PLACEHOLDER_BANNER && (
        <div role="note" className="flex gap-3 rounded-md border border-amber-300 bg-amber-50 p-4 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" aria-hidden />
          <div className="text-sm space-y-1">
            <p className="font-semibold">PLACEHOLDER: this privacy notice has not been written yet.</p>
            <p>
              Until the full notice is published, contact <Email /> with any question about your data.
            </p>
          </div>
        </div>
      )}

      {SECTIONS.map((s) => (
        <section key={s.heading} className="space-y-2">
          <h2 className="text-xl font-semibold">{s.heading}</h2>
          <div className="text-sm leading-relaxed space-y-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1">{s.body}</div>
        </section>
      ))}
    </main>
    <Footer />
  </div>
);

export default Privacy;
