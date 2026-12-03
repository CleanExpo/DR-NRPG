/**
 * The brand suffix for titles that the root layout template does not wrap.
 *
 * The browser <title> gets "| NRPG" from the root layout template ("%s | NRPG").
 * Share-card titles (openGraph.title, twitter.title) are not wrapped by that template,
 * so pages that build them from a generated title call socialTitle() instead.
 */
export const BRAND = 'NRPG';

export function socialTitle(title: string): string {
  return `${title} | ${BRAND}`;
}
