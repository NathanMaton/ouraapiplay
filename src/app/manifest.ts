import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Health Lab — CPAP, Wearable & N-of-1 Health Hub',
    short_name: 'Health Lab',
    description:
      'Unite ResMed CPAP, WHOOP & Oura biometrics, structured N-of-1 experiments, and an AI health coach.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0a0d12',
    theme_color: '#0a0d12',
    orientation: 'portrait-primary',
    categories: ['health', 'fitness', 'lifestyle'],
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
