import type { MetadataRoute } from 'next';

const BASE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://noxes.dev').replace(/\/$/, '');

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/help', '/projects', '/prompt', '/ai-studio', '/privacy', '/terms'],
        disallow: ['/dashboard/', '/api/', '/desktop-auth/', '/sign-in/', '/sign-up/'],
      },
    ],
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
