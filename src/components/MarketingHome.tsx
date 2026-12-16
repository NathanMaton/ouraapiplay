"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Check,
  FileText,
  FlaskConical,
  LockKeyhole,
  MessageSquare,
  ShieldCheck,
} from "lucide-react";
import { AuthDialog } from "./AuthDialog";
import { SampleDashboard } from "./SampleDashboard";
import { SAMPLE_EXPERIMENT } from "@/lib/sample-data";
import {
  readSignupIntent,
  saveSignupIntent,
  type SignupIntent,
} from "@/lib/signup-intent";
import { trackFunnel } from "@/lib/funnel-events";

const freeFeatures = [
  "ResMed SD card, OSCAR CSV & optional myAir imports",
  "WHOOP or Oura on the same wake-day dashboard",
  "Daily energy, focus & mood check-ins",
  "CSV / JSON export & one-click account deletion",
];
const proFeatures = [
  "AI Coach that can work with your health history",
  "Deeper N-of-1 experiment statistics",
  "Shareable, revocable 30-day clinician reports",
  "Scheduled WHOOP / Oura sync & Morning Brief",
];
const faqs = [
  [
    "What can I connect or upload?",
    "Upload a ResMed SD card STR.edf file or OSCAR Summary CSV. You can also import or sync myAir data, and connect WHOOP or Oura. myAir does not include pressure data. Lab of One does not support every CPAP machine.",
  ],
  [
    "Do I need both WHOOP and Oura?",
    "No. Use either wearable, both, or start with CPAP data alone. Missing readings stay missing — they are never treated as zero.",
  ],
  [
    "How are overnight readings lined up?",
    "A night belongs to the morning you wake up. This lets you compare CPAP use, wearable recovery, and your morning check-in on the same date.",
  ],
  [
    "Can I stop sharing a clinician report?",
    "Yes. You choose which sections to include, set an expiration, and can revoke a report link. Anyone with an active link can view it, so share it only with people you trust.",
  ],
  [
    "What does the AI Coach receive?",
    "The Coach receives a summary of your recent health metrics, experiments, and relevant history retrieved to answer your question. This is sent to our AI provider. Never include information you do not want processed by AI.",
  ],
  [
    "How do Pro trials and cancellation work?",
    "Eligible accounts can start a 14-day Pro trial. Review the plan, payment details, trial end date, and any first charge in Stripe Checkout before confirming. Manage or cancel a subscription from Plan & Billing in the app. The free dashboard does not require a subscription.",
  ],
];

export function MarketingHome() {
  const [auth, setAuth] = useState<{
    mode: "signin" | "signup";
    intent: SignupIntent;
  } | null>(null);
  const [interval, setInterval] = useState<"month" | "year">("year");
  useEffect(() => {
    const url = new URL(window.location.href);
    const intent = readSignupIntent();
    if (intent?.plan === "pro") setInterval(intent.interval);
    const mode = url.searchParams.get("auth");
    if (mode === "signup" || mode === "signin")
      setAuth({ mode, intent: intent || { plan: "free" } });
  }, []);
  function openAuth(
    mode: "signin" | "signup",
    requestedIntent?: SignupIntent,
    hero = false,
  ) {
    // Returning email-confirmation users may still need to click Sign in.
    // Only an explicit free signup should replace their saved Pro choice.
    const intent = requestedIntent ??
      (mode === "signin" ? readSignupIntent() : null) ?? { plan: "free" };
    saveSignupIntent(intent);
    const url = new URL(window.location.href);
    url.searchParams.set("auth", mode);
    url.searchParams.set("plan", intent.plan);
    if (intent.plan === "pro") {
      url.searchParams.set("interval", intent.interval);
      url.searchParams.set("tab", "sources");
    } else {
      url.searchParams.delete("interval");
      url.searchParams.delete("tab");
    }
    window.history.replaceState(null, "", url);
    setAuth({ mode, intent });
    if (hero) trackFunnel("hero_cta");
  }
  function closeAuth() {
    setAuth(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("auth");
    window.history.replaceState(null, "", url);
  }
  const baseline =
    SAMPLE_EXPERIMENT.baseline.reduce((a, b) => a + b, 0) /
    SAMPLE_EXPERIMENT.baseline.length;
  const trial =
    SAMPLE_EXPERIMENT.trial.reduce((a, b) => a + b, 0) /
    SAMPLE_EXPERIMENT.trial.length;
  return (
    <div className="marketing">
      <a className="m-skip" href="#main">
        Skip to content
      </a>
      <header className="m-header">
        <div className="m-container m-nav">
          <a className="m-logo" href="/" aria-label="Lab of One home">
            <span>
              <Activity size={20} />
            </span>
            Lab of One<span className="m-logo-period">.</span>
          </a>
          <nav aria-label="Main navigation">
            <a href="#product">Product</a>
            <a href="#pricing">Pricing</a>
            <a href="#privacy">Privacy</a>
          </nav>
          <div className="m-nav-actions">
            <button className="m-signin" onClick={() => openAuth("signin")}>
              Sign in
            </button>
            <button
              className="m-button primary nav-cta"
              onClick={() => openAuth("signup")}
            >
              Start free <ArrowUpRight size={16} />
            </button>
          </div>
        </div>
      </header>
      <main id="main">
        <section className="m-container m-hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="m-dot" /> A LITTLE DATA. A CLEARER PICTURE.
            </div>
            <h1 id="hero-title">
              See your CPAP and wearable data <span>together.</span>
            </h1>
            <p className="hero-description">
              Line up ResMed CPAP, WHOOP or Oura, and how you feel each morning.
              Test one change at a time and share a clear summary with your
              clinician.
            </p>
            <div className="hero-actions">
              <button
                className="m-button primary"
                onClick={() => openAuth("signup", { plan: "free" }, true)}
              >
                Start free <ArrowRight size={18} />
              </button>
              <a
                className="m-button text-button"
                href="#product"
                onClick={() => trackFunnel("hero_cta")}
              >
                Explore sample data <ArrowDown size={16} />
              </a>
            </div>
            <p className="hero-reassurance">
              The CPAP + wearable dashboard is free.
              <br />
              Pro includes a 14-day free trial.
            </p>
          </div>
          <div className="hero-visual">
            <div className="visual-caption">
              <span>LESS APP-SWITCHING. MORE CONTEXT.</span>
              <span>01 / YOUR MORNING</span>
            </div>
            <SampleDashboard />
            <div className="visual-footnote">
              <ShieldCheck size={15} /> Your data. Your questions. Your own lab.
            </div>
          </div>
        </section>
        <section className="compatibility" aria-label="Compatible data sources">
          <div className="m-container compatibility-inner">
            <p>
              Bring the data
              <br />
              <strong>you already have.</strong>
            </p>
            <div>
              <span className="compat-label">FILE UPLOADS</span>
              <span>
                ResMed SD card <small>STR.edf</small>
              </span>
              <span>
                OSCAR <small>Summary CSV</small>
              </span>
            </div>
            <div>
              <span className="compat-label">CONNECTED INTEGRATIONS</span>
              <span>WHOOP</span>
              <span>Oura</span>
              <span className="optional">
                myAir <small>optional</small>
              </span>
            </div>
          </div>
        </section>
        <section id="product" className="m-container m-section product-section">
          <div className="section-top">
            <div>
              <div className="eyebrow">01 / CONNECT THE DOTS</div>
              <h2>Explore a sample morning.</h2>
            </div>
            <p>
              Your sleep therapy in one app. Recovery in another.
              <br className="desktop-break" /> Here, they finally share a
              timeline.
            </p>
          </div>
          <div className="product-proof">
            <div className="product-aside">
              <span className="section-icon">
                <WindIcon />
              </span>
              <h3>
                A night is more than
                <br />a single score.
              </h3>
              <p>
                See CPAP usage and mask leak alongside wearable recovery and
                your own energy check-in.
              </p>
              <p>
                Choose a wake date to see the readings change together. No
                account required.
              </p>
              <div className="small-note">
                <span className="m-dot" /> Synthetic sample. Never someone
                else’s health data.
              </div>
            </div>
            <SampleDashboard interactive />
          </div>
        </section>
        <section className="experiment-section">
          <div className="m-container experiment-layout">
            <div>
              <div className="eyebrow">02 / GET CURIOUS, NOT CERTAIN</div>
              <h2>
                Test one change
                <br />
                at a time.
              </h2>
              <p className="section-description">
                An earlier coffee cutoff. A more consistent bedtime. Compare
                your baseline with the days you followed through — and see
                what’s worth exploring.
              </p>
              <p className="experiment-caution">
                An observed difference is a starting point, not proof of cause.
                Small samples and everyday life can change the picture.
              </p>
            </div>
            <div className="experiment-card">
              <div className="experiment-title">
                <span>
                  <FlaskConical size={18} /> {SAMPLE_EXPERIMENT.title}
                </span>
                <span className="light-badge">Sample data</span>
              </div>
              <div className="experiment-measure">WHOOP RECOVERY · AVERAGE</div>
              <div className="comparison-row">
                <span>
                  Before <small>7 baseline days</small>
                </span>
                <div className="comparison-track">
                  <div style={{ width: `${baseline}%` }} />
                </div>
                <strong>
                  {baseline.toFixed(1)}
                  <small>%</small>
                </strong>
              </div>
              <div className="comparison-row trial-row">
                <span>
                  During <small>7 adhered days</small>
                </span>
                <div className="comparison-track">
                  <div style={{ width: `${trial}%` }} />
                </div>
                <strong>
                  {trial.toFixed(1)}
                  <small>%</small>
                </strong>
              </div>
              <div className="experiment-delta">
                <strong>
                  +{(trial - baseline).toFixed(1)}{" "}
                  <span>percentage points</span>
                </strong>
                <span>Observed difference, not a causal claim</span>
              </div>
              <div className="experiment-notes">
                <span>Baseline n = 7 · Trial n = 7</span>
                <span>
                  1 missed day · 1 missing log
                  <br />
                  Both excluded from the adhered comparison.
                </span>
              </div>
            </div>
          </div>
        </section>
        <section className="m-container m-section">
          <div className="section-top">
            <div>
              <div className="eyebrow">
                03 / TURN NUMBERS INTO A CONVERSATION
              </div>
              <h2>
                Ask a question.
                <br />
                Share what you’re seeing.
              </h2>
            </div>
            <p>
              Make room for better questions —<br />
              for yourself, and for your next appointment.
            </p>
          </div>
          <div className="conversation-grid">
            <article className="coach-example">
              <div className="card-eyebrow">
                <MessageSquare size={17} /> AI COACH{" "}
                <span>Example, not a live answer</span>
              </div>
              <div className="chat-question">
                How did my CPAP night line up with my recovery?
              </div>
              <div className="chat-answer">
                <span className="coach-avatar">
                  <Activity size={17} />
                </span>
                <p>
                  On June 14, you logged <strong>7.7 hours</strong> of CPAP use,
                  an AHI of <strong>1.6 events/h</strong>, and mask leak of{" "}
                  <strong>9.2 L/min</strong> (95th percentile). Your WHOOP
                  recovery was <strong>82%</strong> and energy was{" "}
                  <strong>9/10</strong>.<br />
                  <br />
                  That’s one night, not evidence that CPAP caused the recovery
                  score. What else was different about your evening?
                </p>
              </div>
              <div className="example-footnote">
                Grounded in the sample morning above. Not medical advice.
              </div>
            </article>
            <article className="report-example">
              <div className="card-eyebrow">
                <FileText size={17} /> FOR YOUR NEXT APPOINTMENT
              </div>
              <div className="report-paper">
                <div className="report-paper-top">
                  LAB OF ONE <span>30-DAY SUMMARY</span>
                </div>
                <h3>
                  Your nights.
                  <br />A clearer conversation.
                </h3>
                <div className="report-rule" />
                <div className="report-preview-row">
                  <span>CPAP use & AHI</span>
                  <Check size={15} />
                </div>
                <div className="report-preview-row">
                  <span>Wearable recovery & sleep</span>
                  <Check size={15} />
                </div>
                <div className="report-preview-row">
                  <span>Experiment notes & context</span>
                  <Check size={15} />
                </div>
                <p>Synthetic sample · Read-only</p>
              </div>
              <a className="report-link" href="/sample-report">
                View sample clinician report <ArrowUpRight size={18} />
              </a>
            </article>
          </div>
        </section>
        <section id="privacy" className="m-container privacy-section">
          <div className="privacy-intro">
            <LockKeyhole size={25} />
            <div className="eyebrow">PERSONAL DATA. PERSONAL CONTROL.</div>
            <h2>
              Your health data
              <br />
              stays yours.
            </h2>
          </div>
          <div className="privacy-controls">
            <div>
              <h3>Take it with you. Or delete it.</h3>
              <p>
                Export CSV or JSON, or delete your account and stored health
                data in one step.
              </p>
            </div>
            <div>
              <h3>Share only when you choose.</h3>
              <p>
                Choose report sections, set an expiration, and revoke links.
                Anyone with an active link can view it.
              </p>
            </div>
            <div>
              <h3>Know what the Coach sees.</h3>
              <p>
                Recent metrics, experiments, and relevant retrieved history go
                to the AI provider to answer your question.
              </p>
            </div>
            <div>
              <h3>Protected, with clear limits.</h3>
              <p>
                Connected credentials use AES-256-GCM encryption. Database
                row-level security separates accounts.
              </p>
            </div>
          </div>
          <p className="medical-note">
            For personal tracking and education. Not a medical device,
            diagnosis, or treatment recommendation. Never change CPAP settings
            or prescribed treatment without your clinician.
          </p>
        </section>
        <section id="pricing" className="m-container m-section pricing-section">
          <div className="pricing-heading">
            <div className="eyebrow">A FREE PLACE TO START</div>
            <h2>
              Start free. Go Pro when you
              <br className="desktop-break" /> want deeper answers.
            </h2>
            <p>Bring your data together first. Go further when you’re ready.</p>
          </div>
          <div className="pricing-grid">
            <article className="price-card">
              <div className="price-label">THE EVERYDAY ESSENTIALS</div>
              <h3>Free</h3>
              <div className="price-amount">
                $0 <span>always free</span>
              </div>
              <p>Your morning, all in one place.</p>
              <button
                className="m-button secondary"
                onClick={() => openAuth("signup")}
              >
                Start free <ArrowRight size={17} />
              </button>
              <ul>
                {freeFeatures.map((f) => (
                  <li key={f}>
                    <Check size={17} />
                    {f}
                  </li>
                ))}
              </ul>
              <div className="price-bottom">
                No card needed for the free dashboard.
              </div>
            </article>
            <article className="price-card pro-card">
              <div className="price-label">
                MORE ROOM TO EXPLORE <span>14-day trial</span>
              </div>
              <h3>Pro</h3>
              <div
                className="price-toggle"
                role="group"
                aria-label="Pro billing interval"
              >
                <button
                  aria-pressed={interval === "month"}
                  onClick={() => setInterval("month")}
                >
                  Monthly
                </button>
                <button
                  aria-pressed={interval === "year"}
                  onClick={() => setInterval("year")}
                >
                  Annual <span>Save 27%</span>
                </button>
              </div>
              <div className="price-amount">
                {interval === "year" ? "$6.58" : "$9"} <span>/ month</span>
              </div>
              <p>
                {interval === "year"
                  ? "$79/year billed annually"
                  : "$9/month billed monthly"}
              </p>
              <button
                className="m-button primary"
                onClick={() => openAuth("signup", { plan: "pro", interval })}
              >
                Start 14-day Pro trial <ArrowRight size={17} />
              </button>
              <ul>
                {proFeatures.map((f) => (
                  <li key={f}>
                    <Check size={17} />
                    {f}
                  </li>
                ))}
              </ul>
              <div className="price-bottom">
                For eligible accounts. Review trial end date and payment terms
                at checkout. Cancel in Plan & Billing.
              </div>
            </article>
          </div>
        </section>
        <section className="m-container faq-section">
          <div>
            <div className="eyebrow">A FEW GOOD QUESTIONS</div>
            <h2>Before you begin.</h2>
          </div>
          <div>
            {faqs.map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <span aria-hidden="true">+</span>
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="final-cta m-container">
          <span className="eyebrow">YOUR HEALTH. YOUR CONTEXT.</span>
          <h2>
            Make tomorrow morning
            <br />a little clearer.
          </h2>
          <button
            className="m-button primary"
            onClick={() => openAuth("signup")}
          >
            Start free <ArrowRight size={18} />
          </button>
        </section>
      </main>
      <footer className="m-footer m-container">
        <div>
          <a className="m-logo" href="/">
            <Activity size={20} />
            Lab of One.
          </a>
          <p>A personal lab. Not a prescription.</p>
        </div>
        <nav aria-label="More about Lab of One">
          <a href="/cpap-whoop-oura-dashboard">CPAP + wearables</a>
          <a href="/sleephq-alternative">SleepHQ comparison</a>
          <a href="/guava-alternative">Guava comparison</a>
          <a href="/gyroscope-alternative">Gyroscope comparison</a>
        </nav>
        <span>© {new Date().getFullYear()} Lab of One</span>
      </footer>
      {auth && (
        <AuthDialog mode={auth.mode} intent={auth.intent} onClose={closeAuth} />
      )}
    </div>
  );
}

function WindIcon() {
  return <Activity size={24} />;
}
