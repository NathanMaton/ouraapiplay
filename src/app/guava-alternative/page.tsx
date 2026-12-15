import type { Metadata } from 'next';
import SeoLandingPage, { SITE_URL, type SeoPageConfig } from '@/components/SeoLandingPage';

export const config: SeoPageConfig = {
  slug: '/guava-alternative',
  badge: 'Guava Health Comparison',
  title: 'Guava Health Alternative with CPAP Data | Health Lab',
  description:
    'Guava Health is great for records and labs. If you need ResMed CPAP data next to WHOOP and Oura plus personal experiments, try Health Lab free.',
  h1: 'A Guava Health alternative built for CPAP + wearable data',
  subH1:
    'Guava is a broad health hub for medical records, lab PDFs, symptoms, and family sharing. Health Lab is narrower: it is built for people on CPAP who track wearable recovery and want to run structured self-experiments.',
  sections: [
    {
      heading: 'Choose Guava Health if you need…',
      bullets: [
        'Patient portal connections, lab PDF extraction, and medical record storage',
        'Symptom Body Map, medication reminders, and caregiver/family sharing',
        'Broad device integrations (Garmin, Fitbit, Apple Health, Dexcom, Withings) inside native mobile apps',
      ],
    },
    {
      heading: 'Choose Health Lab if you need…',
      bullets: [
        'Native ResMed CPAP parsing (SD card STR.edf, OSCAR Summary CSV, myAir CSV/JSON)',
        'Wake-day alignment pairing each CPAP therapy night with next-morning WHOOP Recovery and Oura Readiness',
        'Structured N-of-1 experiments with adherence tracking, separated pre-start vs missed baselines, 95% CIs, Hedges’ g, and +1-day lag',
        'Shareable, revocable clinician summary links and an AI Coach focused on CPAP + recovery patterns (Pro)',
      ],
    },
  ],
  comparison: {
    headers: ['Feature', 'Health Lab', 'Guava Health'],
    rows: [
      ['Price', 'Free core; Pro tier for Coach, deep stats & reports', 'Free; Premium $8/mo or $78/yr'],
      ['ResMed CPAP / OSCAR import', 'Yes (STR.edf, OSCAR CSV, myAir)', 'No native CPAP parser'],
      ['WHOOP + Oura', 'Yes (direct + daily sync)', 'Yes (+ Garmin, Fitbit, Apple Health, Dexcom, Withings)'],
      ['Medical records & lab PDFs', 'No', 'Yes (patient portals, lab extraction)'],
      ['Structured N-of-1 experiments', 'Yes (protocol, adherence, 95% CI, Hedges’ g)', 'Automatic correlations, no protocol engine'],
      ['AI assistant', 'Tool-calling AI Coach (Pro)', 'Guava Assistant (voice logging)'],
      ['Platforms', 'Web + installable PWA', 'Web, iOS, Android'],
    ],
    footnote: 'Competitor prices and features as of December 2026.',
  },
  faqs: [
    {
      question: 'Does Health Lab import medical records or blood lab PDFs?',
      answer:
        'No. Health Lab is focused strictly on CPAP therapy, WHOOP/Oura telemetry, daily check-ins, and personal experiments. Guava Health is better suited for medical records and labs.',
    },
    {
      question: 'Is Health Lab free to use?',
      answer:
        'Yes. The CPAP upload workflow, WHOOP/Oura dashboard, Morning Brief, daily check-ins, basic experiments, and CSV/JSON export are free with no card required.',
    },
    {
      question: 'How is my health data protected?',
      answer:
        'Every table uses Supabase row-level security, credentials are encrypted with AES-256-GCM, and you can export or permanently delete your account anytime.',
    },
  ],
};

export const metadata: Metadata = {
  title: config.title,
  description: config.description,
  alternates: { canonical: `${SITE_URL}${config.slug}` },
};

export default function GuavaAlternativePage() {
  return <SeoLandingPage config={config} />;
}
