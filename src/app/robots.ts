import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/components/SeoLandingPage';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/report/'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
