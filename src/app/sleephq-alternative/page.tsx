import type { Metadata } from 'next';
import SeoLandingPage, { SITE_URL, type SeoPageConfig } from '@/components/SeoLandingPage';

export const config: SeoPageConfig = {
  slug: '/sleephq-alternative',
  badge: 'SleepHQ Comparison',
  title: 'SleepHQ Alternative for WHOOP & Oura Users — Free | Lab of One',
  description:
    "Love SleepHQ's CPAP charts but also wear WHOOP or Oura? Lab of One puts AHI, leak and usage next to recovery and HRV. Free to start.",
  h1: 'A SleepHQ alternative for CPAP users who also wear WHOOP or Oura',
  subH1:
    "SleepHQ is excellent for breath-by-breath CPAP analysis, and if waveforms are what you need, keep using it. Lab of One answers a different question: did last night's therapy actually change how recovered you are today?",
  sections: [
    {
      heading: 'Where SleepHQ is stronger',
      bullets: [
        'Breath-by-breath flow waveforms, pressure curves, and detailed event flags',
        'Magic Uploader hardware and broad multi-machine support (including Philips DreamStation and O2 rings)',
        'Dedicated native iOS and Android apps built specifically for CPAP waveform review',
      ],
    },
    {
      heading: 'Where Lab of One is different',
      bullets: [
        'Direct WHOOP v2 and Oura v2 integrations with daily background sync and a Morning Brief',
        'Automatic night-to-morning alignment putting CPAP AHI, usage, and p95 leak beside HRV, resting HR, and recovery/readiness',
        'Structured N-of-1 experiments (hypothesis, adherence logging, separated pre-start vs missed baselines, 95% CIs, Hedges’ g, +1-day lag)',
        'Tool-calling AI Coach over your combined CPAP + wearable history, plus revocable clinician report links (Pro)',
      ],
    },
    {
      heading: 'Using both together',
      body: 'Many CPAP users keep OSCAR or SleepHQ for deep waveform checks and upload their ResMed STR.edf or OSCAR Summary CSV to Lab of One to track how mask changes, mouth tape, or pressure adjustments correlate with morning WHOOP Recovery or Oura Readiness.',
    },
  ],
  comparison: {
    headers: ['Feature', 'Lab of One', 'SleepHQ'],
    rows: [
      ['Price', 'Free core; Pro $9/mo or $79/yr (14-day free trial)', 'Free Basic (1 device, 30-day history); Pro $14.90/mo or $149/yr'],
      ['CPAP import', 'ResMed SD STR.edf, OSCAR Summary CSV, myAir CSV/JSON', 'SD card, Magic Uploader, multi-machine incl. DreamStation & O2 Ring'],
      ['Waveforms & event flags', 'No (nightly summaries only)', 'Yes'],
      ['WHOOP / Oura', 'Direct OAuth connection + daily sync', 'Via Apple / Google Health sync (Pro)'],
      ['N-of-1 experiments + daily check-ins', 'Yes (95% CI, Hedges’ g, +1d lag on Pro)', 'No'],
      ['Clinician sharing', 'Revocable print/PDF report links (Pro)', 'Share links + AI Insights PDF'],
      ['Platforms', 'Web + installable PWA', 'Web, iOS, Android'],
    ],
    footnote: 'Competitor prices and features as of December 2026.',
  },
  faqs: [
    {
      question: 'Should I switch completely from SleepHQ to Lab of One?',
      answer:
        'Only if you only need nightly summaries. If you inspect breath-by-breath flow limitations or event flags, keep SleepHQ or OSCAR alongside Lab of One.',
    },
    {
      question: 'How do I import my CPAP history without giving away my myAir password?',
      answer:
        'Upload STR.edf straight from your ResMed SD card or export a Summary CSV from OSCAR. No myAir password is required.',
    },
    {
      question: 'Can I export or delete my data later?',
      answer:
        'Yes. You can download your entire history as CSV or JSON anytime and delete your account permanently from the Sources & Account tab.',
    },
  ],
};

export const metadata: Metadata = {
  title: config.title,
  description: config.description,
  alternates: { canonical: `${SITE_URL}${config.slug}` },
};

export default function SleepHqAlternativePage() {
  return <SeoLandingPage config={config} />;
}
