/** @jest-environment node */
/**
 * The sitemap must list only URLs that the page itself lets search engines index.
 *
 * The oracle is the page's own generateMetadata, not a copy of its rule, so the
 * test fails whenever the sitemap and the page disagree, whatever the cause.
 */
import sitemap from '@/app/sitemap';
import { generateMetadata } from '@/app/[city]/[service]/page';
import { generateCityServicePageData } from '@/lib/seo/city-service-generator';
import { SITE_URL } from '@/lib/seo/site-url';

// The CMS is an external boundary; this test is about the generated location URLs.
jest.mock('@/lib/resources/margot', () => ({
  getMargotResourceListing: async () => ({ resources: [] }),
  margotResourcePath: (slug: string) => `/resources/margot/${slug}`,
}));
jest.mock('next/navigation', () => ({ notFound: () => { throw new Error('NEXT_NOT_FOUND'); } }));

function pathOf(url: string): string {
  return url.startsWith(SITE_URL) ? url.slice(SITE_URL.length) || '/' : new URL(url).pathname;
}

describe('sitemap lists only indexable pages', () => {
  let urls: string[];

  beforeAll(async () => {
    urls = (await sitemap()).map((entry) => entry.url);
  });

  it('lists each URL once', () => {
    const seen = new Set<string>();
    const duplicates = urls.filter((url) => (seen.has(url) ? true : (seen.add(url), false)));
    expect(duplicates).toEqual([]);
  });

  it('does not list /contractor/code-of-conduct, which redirects to /login', () => {
    expect(urls.map(pathOf)).not.toContain('/contractor/code-of-conduct');
  });

  it('lists no city/service page that the page itself marks noindex', async () => {
    const cityService = urls
      .map(pathOf)
      .map((p) => p.split('/').filter(Boolean))
      .filter((parts) => parts.length === 2 && generateCityServicePageData(parts[0], parts[1]) !== null);

    // Positive control: the check must have city/service URLs to judge, and must
    // still include a known capital-city page (the fix cannot empty the list).
    expect(cityService.length).toBeGreaterThan(100);
    expect(urls.map(pathOf)).toContain('/sydney/water-damage');

    const noindex: string[] = [];
    for (const [city, service] of cityService) {
      const meta = await generateMetadata({ params: Promise.resolve({ city, service }) });
      const robots = meta.robots as { index?: boolean } | undefined;
      if (robots?.index === false) noindex.push(`/${city}/${service}`);
    }
    expect(noindex.slice(0, 5)).toEqual([]);
    expect(noindex.length).toBe(0);
  });

  it('keeps a known suburb page out of the sitemap and out of the index (negative control)', async () => {
    // Parramatta is a Sydney suburb: its page exists but must not be indexed or listed.
    expect(generateCityServicePageData('parramatta', 'water-damage')).not.toBeNull();
    expect(urls.map(pathOf)).not.toContain('/parramatta/water-damage');
    const meta = await generateMetadata({ params: Promise.resolve({ city: 'parramatta', service: 'water-damage' }) });
    expect((meta.robots as { index?: boolean }).index).toBe(false);
  });

  it('brands the share-card titles of a generated page exactly once', async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ city: 'sydney', service: 'water-damage' }) });
    const count = (t: unknown) => String(t).split('NRPG').length - 1;
    expect(count(meta.title)).toBe(0); // the root template adds it to the browser title
    expect(count(meta.openGraph?.title)).toBe(1);
    expect(count(meta.twitter?.title)).toBe(1);
  });
});
