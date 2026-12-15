import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Health Lab — Whoop, Oura & Energy Experiments',
  description:
    'Personal health data hub uniting Whoop, Oura, daily energy check-ins, N=1 experiments, and future passive workspace camera feeds.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-[#0a0d12] text-slate-100 antialiased min-h-screen">{children}</body>
    </html>
  );
}
