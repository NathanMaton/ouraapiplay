import type { Metadata } from 'next';
import SeoLandingPage, { SITE_URL, type SeoPageConfig } from '@/components/SeoLandingPage';

export const config: SeoPageConfig = {
  slug: '/gyroscope-alternative',
  badge: 'Gyroscope Comparison',
  title: 'Gyroscope Alternative — Free CPAP + WHOOP/Oura Dashboard | Health Lab',
  description:
    'Want Gyroscope-style insight without ~$365/yr or an iPhone? Health Lab is a free web dashboard for CPAP, WHOOP and Oura data, with an optional AI Coach.',
  h1: 'A free, web-based Gyroscope alternative for CPAP and wearable data',
  subH1:
    "Gyroscope is one of the most polished all-in-one trackers, but it is iOS/Mac-first and its One plan costs roughly $1 a day. Health Lab runs in any browser (Android, iOS, or desktop), is free for the core dashboard, and covers what Gyroscope doesn't: CPAP therapy.",
  sections: [
    {
      heading: 'Where Gyroscope is stronger',
      bullets: [
        'Polished native iOS and Apple Silicon Mac design with unified Health Score',
        'Food XRAY photo nutrition logging, body-composition tracking, and Apple Watch / CGM integrations',
        'MCP Bridge and optional 1-on-1 human coaches on its Max tier',
      ],
    },
    {
      heading: 'Where Health Lab fits better',
      bullets: [
        'Built-in ResMed CPAP support (SD card STR.edf, OSCAR Summary CSV, myAir CSV/JSON) aligned to morning recovery',
        'Browser-based web app + installable PWA so Android, Windows, Linux, and iPhone users all get the full experience',
        'Free core dashboard for WHOOP + Oura + CPAP with daily sync, Morning Brief, full CSV/JSON export, and account deletion',
        'Structured N-of-1 experiments with 95% confidence intervals, Hedges’ g effect sizes, +1-day lag, and shareable clinician links (Pro)',
      ],
    },
  ],
  comparison: {
    headers: ['Feature', 'Health Lab', 'Gyroscope'],
    rows: [
      ['Price', 'Free core; Pro tier for Coach, deep stats & reports', 'Free (30-day history); One ≈ $365/yr; Max $129–249/mo'],
      ['Platforms', 'Web + PWA (Android, iOS, desktop)', 'iOS + Apple Silicon Mac'],
      ['CPAP therapy (ResMed / OSCAR)', 'Yes', 'No'],
      ['WHOOP / Oura', 'Yes (direct + daily sync)', 'Yes (+ Apple Watch, Garmin, CGM, scales)'],
      ['Nutrition photo logging', 'No', 'Yes (Food XRAY)'],
      ['Structured N-of-1 experiments', 'Yes (pre-start vs missed, 95% CI, Hedges’ g)', 'No protocol engine'],
      ['AI coach', 'Tool-calling AI Coach (Pro)', '24/7 AI coach; human coach on Max'],
      ['Data export & account deletion', 'Full CSV/JSON export + self-serve delete', 'Account settings'],
    ],
    footnote: 'Competitor prices and features as of December 2026.',
  },
  faqs: [
    {
      question: 'Does Health Lab work on Android without an iPhone or Mac?',
      answer:
        'Yes. Health Lab is a web application and installable PWA, so it runs identically on Android, iOS, Windows, macOS, and Linux.',
    },
    {
      question: 'Does Health Lab include food photo logging like Gyroscope?',
      answer:
        'No. Health Lab is focused on CPAP therapy, WHOOP/Oura recovery & sleep, daily subjective check-ins, and structured N-of-1 experiments.',
    },
    {
      question: 'What is included in the free tier?',
      answer:
        'CPAP file uploads (STR.edf, OSCAR CSV, myAir), direct WHOOP and Oura connections, daily background sync, Morning Brief, basic experiments, and full CSV/JSON export.',
    },
  ],
};

export const metadata: Metadata = {
  title: config.title,
  description: config.description,
  alternates: { canonical: `${SITE_URL}${config.slug}` },
};

export default function GyroscopeAlternativePage() {
  return <SeoLandingPage config={config} />;
}
