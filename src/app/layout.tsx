import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Health Lab — CPAP, Wearable & N-of-1 Experiment Hub',
  description:
    'Unite ResMed CPAP therapy, WHOOP & Oura biometrics, statistical N-of-1 experiments, shareable clinician reports, and an AI health coach.',
  applicationName: 'Health Lab',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Health Lab',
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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-[#0a0d12] text-slate-100 antialiased min-h-screen">{children}</body>
    </html>
  );
}
