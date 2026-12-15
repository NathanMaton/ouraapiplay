import Link from 'next/link';
import { Activity, ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';

export interface SeoSection {
  heading: string;
  body?: string;
  bullets?: string[];
}

export interface ComparisonTable {
  headers: string[];
  rows: string[][];
  footnote?: string;
}

export interface SeoFaq {
  question: string;
  answer: string;
}

export interface SeoPageConfig {
  slug: string;
  title: string;
  description: string;
  h1: string;
  subH1: string;
  badge: string;
  sections: SeoSection[];
  comparison: ComparisonTable;
  faqs: SeoFaq[];
}

const ALL_GUIDES = [
  { href: '/cpap-whoop-oura-dashboard', label: 'CPAP + WHOOP/Oura Dashboard' },
  { href: '/sleephq-alternative', label: 'SleepHQ Alternative' },
  { href: '/guava-alternative', label: 'Guava Health Alternative' },
  { href: '/gyroscope-alternative', label: 'Gyroscope Alternative' },
];

export const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://ouraapiplay.vercel.app').replace(
  /\/$/,
  ''
);

export function buildStructuredData(config: SeoPageConfig) {
  const softwareApp = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Health Lab',
    applicationCategory: 'HealthApplication',
    operatingSystem: 'Web',
    url: `${SITE_URL}${config.slug}`,
    description: config.description,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
  };

  const faqPage = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: config.faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };

  return { softwareApp, faqPage };
}

export default function SeoLandingPage({ config }: { config: SeoPageConfig }) {
  const { softwareApp, faqPage } = buildStructuredData(config);
  const otherGuides = ALL_GUIDES.filter((g) => g.href !== config.slug);

  return (
    <div className="min-h-screen bg-[#0a0d12] text-slate-100">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareApp) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqPage) }}
      />

      <header className="border-b border-[#1e2636] bg-[#0a0d12]/90 backdrop-blur sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2 text-white font-semibold text-sm">
            <Activity className="w-4 h-4 text-emerald-400" />
            Health Lab
          </Link>
          <div className="flex items-center gap-3 text-xs">
            <Link href="/cpap-whoop-oura-dashboard" className="hidden sm:inline text-slate-400 hover:text-slate-200">
              Dashboard
            </Link>
            <Link href="/sleephq-alternative" className="hidden md:inline text-slate-400 hover:text-slate-200">
              vs SleepHQ
            </Link>
            <Link href="/guava-alternative" className="hidden md:inline text-slate-400 hover:text-slate-200">
              vs Guava
            </Link>
            <Link href="/gyroscope-alternative" className="hidden md:inline text-slate-400 hover:text-slate-200">
              vs Gyroscope
            </Link>
            <Link
              href="/"
              className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400"
            >
              Start free
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-12">
        <section className="space-y-5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            {config.badge}
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight">
            {config.h1}
          </h1>
          <p className="text-base text-slate-300 leading-relaxed max-w-3xl">{config.subH1}</p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm hover:bg-emerald-400"
            >
              Start free — upload CPAP or connect WHOOP/Oura
              <ArrowRight className="w-4 h-4" />
            </Link>
            <span className="text-xs text-slate-400">No card required. Works in any browser + installable PWA.</span>
          </div>
        </section>

        <section className="space-y-6">
          {config.sections.map((section) => (
            <div
              key={section.heading}
              className="rounded-2xl border border-[#242e40] bg-[#121720] p-6 space-y-3"
            >
              <h2 className="text-lg font-semibold text-white">{section.heading}</h2>
              {section.body && (
                <p className="text-sm text-slate-300 leading-relaxed">{section.body}</p>
              )}
              {section.bullets && section.bullets.length > 0 && (
                <ul className="space-y-2 pt-1">
                  {section.bullets.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-sm text-slate-300">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>

        <section className="rounded-2xl border border-[#242e40] bg-[#121720] p-6 space-y-4">
          <h2 className="text-lg font-semibold text-white">Honest comparison</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-[#242e40] text-slate-400">
                  {config.comparison.headers.map((header) => (
                    <th key={header} className="py-2.5 pr-4 font-semibold">
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {config.comparison.rows.map((row) => (
                  <tr key={row[0]} className="border-b border-[#1a2232] text-slate-200">
                    {row.map((cell, idx) => (
                      <td
                        key={`${row[0]}-${idx}`}
                        className={`py-2.5 pr-4 ${idx === 0 ? 'font-medium text-white' : 'text-slate-300'}`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-500">
            {config.comparison.footnote ||
              'Competitor prices and feature sets as of December 2026. Check each vendor site for current pricing.'}
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-white">Frequently asked questions</h2>
          <div className="space-y-3">
            {config.faqs.map((faq) => (
              <div
                key={faq.question}
                className="rounded-xl border border-[#242e40] bg-[#121720] p-5 space-y-1.5"
              >
                <h3 className="text-sm font-semibold text-white">{faq.question}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{faq.answer}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-white">Ready to line up your data?</h2>
            <p className="text-xs text-slate-300">
              Start free — upload a ResMed SD card or OSCAR export and connect WHOOP or Oura. No card required.
            </p>
          </div>
          <Link
            href="/"
            className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-sm hover:bg-emerald-400"
          >
            Open Health Lab
            <ArrowRight className="w-4 h-4" />
          </Link>
        </section>

        <footer className="border-t border-[#1e2636] pt-6 space-y-4 text-xs text-slate-400">
          <div className="flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <p>
              Not medical advice: Health Lab visualizes your personal metrics and observational experiments.
              Talk to your sleep clinician before changing CPAP pressure or therapy settings.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/" className="text-slate-300 hover:text-white">
              Health Lab Home
            </Link>
            {otherGuides.map((guide) => (
              <Link key={guide.href} href={guide.href} className="text-slate-400 hover:text-white">
                {guide.label}
              </Link>
            ))}
          </div>
        </footer>
      </main>
    </div>
  );
}
