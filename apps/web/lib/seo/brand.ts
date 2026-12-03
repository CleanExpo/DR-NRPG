/**
 * The one owner of the brand on titles that the root layout template does not wrap.
 *
 * The browser <title> gets "| NRPG" from the root layout template ("%s | NRPG").
 * Share-card titles (openGraph.title, twitter.title) are not wrapped by that template,
 * so every share-card title computed from a value goes through socialTitle().
 * A title that already names the brand is returned unchanged, so calling it can
 * never print the brand twice. __tests__/lib/seo/title-brand-once.test.ts fails if a
 * computed share-card title in app/ or lib/seo/ skips this function.
 */
export const BRAND = 'NRPG';

export function socialTitle(title: string): string {
  return title.includes(BRAND) ? title : `${title} | ${BRAND}`;
}
