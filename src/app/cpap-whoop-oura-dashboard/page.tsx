import type { Metadata } from 'next';
import SeoLandingPage, { SITE_URL, type SeoPageConfig } from '@/components/SeoLandingPage';

export const config: SeoPageConfig = {
  slug: '/cpap-whoop-oura-dashboard',
  badge: 'Free CPAP + Wearable Dashboard',
  title: 'CPAP + WHOOP & Oura Dashboard — Free | Health Lab',
  description:
    'See your ResMed CPAP AHI, leak and usage next to WHOOP recovery and Oura readiness on one timeline. Free. Upload an SD card or OSCAR export.',
  h1: 'See your CPAP therapy and your WHOOP/Oura recovery on one timeline',
  subH1:
    "Health Lab is a free web app and installable PWA that lines up last night's AHI, mask leak and usage with this morning's HRV, readiness and sleep, so you can see whether a good therapy night actually shows up in your recovery.",
  sections: [
    {
      heading: 'Why CPAP users with a wearable need one view',
      body: 'Your CPAP machine logs therapy per night (AHI, hours used, p95 mask leak, median pressure). Your WHOOP strap or Oura ring scores the morning you wake up (recovery, readiness, HRV, resting HR, sleep). Neither app shows the other. Health Lab aligns each therapy night to the following wake-up morning so patterns are immediately visible.',
    },
    {
      heading: 'What you get free',
      bullets: [
        'ResMed SD card (STR.edf), OSCAR Summary CSV, and myAir CSV/JSON file uploads (plus optional myAir sync)',
        'Direct WHOOP v2 and Oura v2 connections with daily background sync and a Morning Brief',
        'Nightly CPAP AHI, usage hours, p95 leak, and median pressure aligned beside recovery/readiness, HRV, resting HR, and sleep',
        'Daily 1–10 energy, focus, and mood check-ins plus basic before/after personal experiments',
        'Installable web PWA, full CSV/JSON data export, and self-serve account deletion',
      ],
    },
    {
      heading: 'Pro: AI Coach, deeper N-of-1 statistics, and clinician reports',
      bullets: [
        'Tool-calling AI Coach that queries your full history, compares threshold conditions, and analyzes experiments (describes associations only — never diagnoses or changes pressure settings)',
        'Deep N-of-1 statistics separating pre-start baseline from missed days, with Welch 95% confidence intervals, Hedges’ g effect sizes, and a +1-day lag toggle for evening interventions',
        'Revocable, print/PDF-ready shareable clinician and coach report links (personal notes excluded by default)',
      ],
    },
    {
      heading: 'How it works & privacy',
      bullets: [
        '1) Sign in with Google or email. 2) Upload your ResMed STR.edf or OSCAR Summary CSV. 3) Connect WHOOP and/or Oura. 4) Check your Morning Brief.',
        'Every database table enforces Supabase row-level security (RLS), and stored OAuth/sync credentials are encrypted with AES-256-GCM. File upload avoids sharing any myAir password.',
        'Export your full history as CSV or JSON anytime, or permanently delete your account and Health Lab data in one step.',
      ],
    },
  ],
  comparison: {
    headers: ['Feature', 'Health Lab (Free)', 'SleepHQ (Free / Pro $149/yr)', 'OSCAR (Free desktop)', 'WHOOP / Oura apps'],
    rows: [
      ['ResMed nightly summary (AHI, leak, usage, pressure)', 'Yes (upload)', 'Yes', 'Yes', 'No'],
      ['Breath-by-breath waveforms', 'No', 'Yes', 'Yes', 'No'],
      ['WHOOP recovery & HRV', 'Yes (direct)', 'Via Apple/Google Health (Pro)', 'No', 'WHOOP only'],
      ['Oura readiness & HRV', 'Yes (direct)', 'Via Apple/Google Health (Pro)', 'No', 'Oura only'],
      ['CPAP night aligned to next-morning recovery', 'Yes', 'No', 'No', 'No'],
      ['Personal experiments (before/after + stats)', 'Yes (basic free; deep Pro)', 'No', 'No', 'WHOOP Journal only'],
      ['AI chat over combined CPAP + wearable data', 'Pro', 'AI Insights PDF reports', 'No', 'Own wearable data only'],
      ['Platform', 'Web + PWA', 'Web, iOS, Android', 'Win / Mac / Linux', 'iOS, Android'],
    ],
    footnote: 'Competitor prices and features as of December 2026.',
  },
  faqs: [
    {
      question: 'Does Health Lab work with ResMed AirSense 10 and AirSense 11?',
      answer:
        'Yes. Upload the STR.edf file directly from your ResMed SD card, or export a Summary CSV from OSCAR. myAir CSV/JSON exports are also supported.',
    },
    {
      question: 'Do I need both WHOOP and Oura?',
      answer:
        'No. You can connect WHOOP alone, Oura alone, both together, or start with CPAP uploads and daily check-ins only.',
    },
    {
      question: 'Does Health Lab replace OSCAR or SleepHQ for breath-by-breath waveforms?',
      answer:
        'No. Health Lab focuses on nightly therapy summaries aligned with morning wearable recovery. Keep using OSCAR or SleepHQ whenever you want flow-rate waveforms or event flags.',
    },
    {
      question: 'Does it work on Android and iPhone?',
      answer:
        'Yes. Health Lab runs in any mobile or desktop browser and can be installed to your home screen as a PWA.',
    },
  ],
};

export const metadata: Metadata = {
  title: config.title,
  description: config.description,
  alternates: { canonical: `${SITE_URL}${config.slug}` },
};

export default function CpapWhoopOuraDashboardPage() {
  return <SeoLandingPage config={config} />;
}
