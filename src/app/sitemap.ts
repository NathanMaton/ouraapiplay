import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/components/SeoLandingPage';

export default function sitemap(): MetadataRoute.Sitemap {
  const routes = [
    '/',
    '/cpap-whoop-oura-dashboard',
    '/sleephq-alternative',
    '/guava-alternative',
    '/gyroscope-alternative',
  ];

  return routes.map((route) => ({
    url: `${SITE_URL}${route === '/' ? '' : route}`,
    changeFrequency: route === '/' ? 'weekly' : 'monthly',
    priority: route === '/' ? 1.0 : 0.8,
  }));
}
