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

// The brand as a whole word, any case: "Nrpg guide" names it, "INRPG Solutions" does not.
const BRAND_WORD = /\bNRPG\b/i;

export function socialTitle(title: string): string {
  return BRAND_WORD.test(title) ? title : `${title} | ${BRAND}`;
}

/**
 * "<name><sep><label>" where the label names the brand (e.g. "NRPG Store").
 * When the name already names the brand (a product called "NRPG Hi-Vis Polo"),
 * the brand is dropped from the label, so the title names NRPG once.
 * Use this whenever a title joins data to a brand label; the title test rejects
 * a template title that mixes data with a literal NRPG.
 */
export function titleWithBrandLabel(name: string, label: string, sep = ' | '): string {
  if (!BRAND_WORD.test(name)) return `${name}${sep}${label}`;
  const rest = label.replace(BRAND_WORD, '').replace(/\s+/g, ' ').trim();
  return rest ? `${name}${sep}${rest}` : name;
}
