import type { Metadata, Viewport } from 'next';
import './globals.css';
import './marketing.css';
import localFont from 'next/font/local';
import { SITE_URL } from '@/components/SeoLandingPage';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Lab of One — CPAP, Wearable & N-of-1 Experiment Hub',
  description:
    'Unite ResMed CPAP therapy, WHOOP & Oura biometrics, statistical N-of-1 experiments, shareable clinician reports, and an AI health coach.',
  applicationName: 'Lab of One',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Lab of One',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/icon-192.png',
  },
};

export const viewport: Viewport = {
  themeColor: '#0a0d12',
  width: 'device-width',
  initialScale: 1,
};

const inter = localFont({ src: './fonts/InterVariable.woff2', weight: '100 900', display: 'swap' });

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className={`${inter.className} bg-[#0a0d12] text-slate-100 antialiased min-h-screen`}>{children}</body>
    </html>
  );
}
