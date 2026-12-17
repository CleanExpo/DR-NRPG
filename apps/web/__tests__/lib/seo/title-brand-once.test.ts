/** @jest-environment node */
/**
 * The brand "NRPG" must appear once in every page title.
 *
 * One owner: the root layout's title template ("%s | NRPG") adds the brand.
 * So a page's own title must not contain it, or the browser shows "... | NRPG | NRPG".
 * A title whose wording needs the brand ("About NRPG", "NRPG Store") is written as
 * { absolute: '...' }, which skips the template; it must then contain NRPG at most once.
 * Social-share titles (openGraph, twitter) do not use the template and are not checked.
 *
 * Named limit: titles that come from CMS data at run time (for example a resource's
 * metaTitle) are not visible to this source scan.
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { generateCityServicePageData } from '@/lib/seo/city-service-generator';
import { pageGenerator } from '@/lib/content/page-generator';
import { generateCategoryMetadata, generateServiceMetadata } from '@/lib/seo/service-page-seo';
import { socialTitle, titleWithBrandLabel } from '@/lib/seo/brand';
import { products } from '@/lib/printful/products';

const APP_DIR = path.join(__dirname, '..', '..', '..', 'app');
const SEO_DIR = path.join(__dirname, '..', '..', '..', 'lib', 'seo');
const BRAND = /NRPG/;

/**
 * Share-card titles (openGraph.title / twitter.title) computed from a value must go
 * through socialTitle(): the root template does not brand them. Hand-written string
 * literals are left to their authors (named limit).
 */
export function unbrandedCardTitles(fileName: string, source: string): string[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const bad: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && ['openGraph', 'twitter'].includes(node.name.text)
        && ts.isObjectLiteralExpression(node.initializer)) {
      for (const p of node.initializer.properties) {
        if (!p.name || !ts.isIdentifier(p.name) || p.name.text !== 'title') continue;
        if (ts.isShorthandPropertyAssignment(p)) { bad.push(p.getText(sf)); continue; }
        if (!ts.isPropertyAssignment(p)) continue;
        const v = p.initializer;
        const literal = ts.isStringLiteral(v) || ts.isNoSubstitutionTemplateLiteral(v);
        const wrapped = ts.isCallExpression(v) && ts.isIdentifier(v.expression)
          && ['socialTitle', 'titleWithBrandLabel'].includes(v.expression.text);
        // socialTitle(`${data} — NRPG ...`) cannot remove a second brand the data brings.
        const arg = wrapped ? (v as ts.CallExpression).arguments[0] : undefined;
        const mixesDataAndBrand = !!arg && ts.isTemplateExpression(arg) && arg.getText(sf).includes('NRPG');
        if ((!literal && !wrapped) || mixesDataAndBrand) bad.push(v.getText(sf));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return bad;
}

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(e.name) ? [full] : [];
  });
}

type Found = { title: string; hasBrand: boolean };

/**
 * A title breaks the rule if a template-wrapped title names the brand, an absolute one names
 * it twice, or any title joins data ("${}") to a literal NRPG: the data can bring a second
 * brand (a product called "NRPG Hi-Vis Polo"), so such titles must use titleWithBrandLabel().
 */
function breaksRule(text: string, absolute: boolean): boolean {
  if (text.includes('${}') && text.includes('NRPG')) return true;
  const count = text.split('NRPG').length - 1;
  return absolute ? count > 1 : count > 0;
}

/** Literal text of a title expression; substitutions become "${}". */
function literalText(node: ts.Node, sf: ts.SourceFile, consts: Map<string, ts.Expression>): string | null {
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node)) return literalText(node.expression, sf, consts);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) {
    return node.head.text + node.templateSpans.map((s) => '${}' + s.literal.text).join('');
  }
  if (ts.isIdentifier(node) && consts.has(node.text)) return literalText(consts.get(node.text)!, sf, new Map());
  return null; // a value computed elsewhere (generator or CMS): covered by the generator tests below
}

/** Page-level metadata titles declared in one route file. */
export function scanTitles(fileName: string, source: string): Found[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const consts = new Map<string, ts.Expression>();
  const objects: ts.ObjectLiteralExpression[] = [];
  // Metadata is either an object literal, or a helper call such as
  // generateCategoryMetadata({ title, ... }) whose settings object carries the title.
  const pushMetadata = (expr: ts.Expression): void => {
    if (ts.isObjectLiteralExpression(expr)) objects.push(expr);
    else if (ts.isCallExpression(expr) && expr.arguments[0] && ts.isObjectLiteralExpression(expr.arguments[0])) {
      objects.push(expr.arguments[0]);
    }
  };

  const visit =(node: ts.Node, inGenerateMetadata: boolean): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      consts.set(node.name.text, node.initializer);
      if (node.name.text === 'metadata') pushMetadata(node.initializer);
    }
    const isGen = ts.isFunctionDeclaration(node) && node.name?.text === 'generateMetadata';
    if (inGenerateMetadata && ts.isReturnStatement(node) && node.expression) pushMetadata(node.expression);
    ts.forEachChild(node, (child) => visit(child, inGenerateMetadata || isGen));
  };
  visit(sf, false);

  const found: Found[] = [];
  for (const obj of objects) {
    for (const prop of obj.properties) {
      const name = prop.name && (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) ? prop.name.text : null;
      if (name !== 'title') continue;
      const value = ts.isShorthandPropertyAssignment(prop) ? prop.name : ts.isPropertyAssignment(prop) ? prop.initializer : null;
      if (!value) continue;
      if (ts.isObjectLiteralExpression(value)) {
        // { absolute } skips the template; { default, template } is the root layout's owner.
        const abs = value.properties.find(
          (p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === 'absolute',
        );
        const absText = abs ? literalText(abs.initializer, sf, consts) : null;
        if (absText !== null) found.push({ title: absText, hasBrand: breaksRule(absText, true) });
        continue;
      }
      const text = literalText(value, sf, consts);
      if (text !== null) found.push({ title: text, hasBrand: breaksRule(text, false) });
    }
  }
  return found;
}

function routeFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return routeFiles(full);
    return /^(page|layout)\.tsx?$/.test(e.name) ? [full] : [];
  });
}

describe('brand appears once in page titles', () => {
  it('the scanner catches a planted doubled brand (control)', () => {
    const planted = scanTitles('x.tsx', "export const metadata = { title: 'Planted | NRPG', openGraph: { title: 'ok | NRPG' } }");
    expect(planted).toEqual([{ title: 'Planted | NRPG', hasBrand: true }]);
    const viaConst = scanTitles('y.tsx', "export async function generateMetadata() { const title = `${'a'} | NRPG Store`; return { title } }");
    expect(viaConst.map((f) => f.hasBrand)).toEqual([true]);
    const absolute = scanTitles('z.tsx', "export const metadata = { title: { absolute: 'About NRPG | Platform' } }");
    expect(absolute).toEqual([{ title: 'About NRPG | Platform', hasBrand: false }]);
    const absoluteTwice = scanTitles('w.tsx', "export const metadata = { title: { absolute: 'NRPG Store | NRPG' } }");
    expect(absoluteTwice.map((f) => f.hasBrand)).toEqual([true]);
    const viaHelper = scanTitles('v.tsx', "export const metadata = generateCategoryMetadata({ title: 'Flood | NRPG', slug: 'x' })");
    expect(viaHelper.map((f) => f.hasBrand)).toEqual([true]);
  });

  it('no route file sets a page title that already contains NRPG', () => {
    const files = routeFiles(APP_DIR);
    const all = files.flatMap((f) =>
      scanTitles(f, fs.readFileSync(f, 'utf8')).map((t) => ({ file: path.relative(APP_DIR, f), ...t })),
    );
    // Positive control: the scan must actually see the site's titles.
    expect(all.length).toBeGreaterThan(50);
    expect(all.filter((t) => t.hasBrand).map((t) => `${t.file}: ${t.title}`)).toEqual([]);
  });

  it('the card-title guard catches a computed share-card title that skips socialTitle (control)', () => {
    expect(unbrandedCardTitles('x.ts', 'const m = { openGraph: { title: config.title }, twitter: { title } }'))
      .toEqual(['config.title', 'title']);
    expect(unbrandedCardTitles('y.ts', "const m = { openGraph: { title: socialTitle(config.title) }, twitter: { title: 'Hand written' } }"))
      .toEqual([]);
  });

  it('every computed share-card title in app/ and lib/seo/ goes through socialTitle()', () => {
    const files = [...sourceFiles(APP_DIR), ...sourceFiles(SEO_DIR)];
    expect(files.length).toBeGreaterThan(100); // positive control: the scan sees the code
    const bad = files.flatMap((f) =>
      unbrandedCardTitles(f, fs.readFileSync(f, 'utf8')).map((t) => `${path.relative(path.join(APP_DIR, '..'), f)}: ${t}`),
    );
    expect(bad).toEqual([]);
  });

  it('a title that joins data to a literal NRPG is caught (control)', () => {
    const page = scanTitles('s.tsx', 'export async function generateMetadata() { return { title: { absolute: `${p.name} | NRPG Store` } } }');
    expect(page.map((f) => f.hasBrand)).toEqual([true]);
    expect(unbrandedCardTitles('c.ts', 'const m = { openGraph: { title: socialTitle(`${p.name} — NRPG Store`) } }')).toHaveLength(1);
    expect(unbrandedCardTitles('d.ts', "const m = { openGraph: { title: titleWithBrandLabel(p.name, 'NRPG Store', ' — ') } }")).toEqual([]);
  });

  it('every store product title names NRPG exactly once (catalogue-backed)', () => {
    const count = (t: string) => t.split('NRPG').length - 1;
    expect(products.length).toBeGreaterThan(10);
    expect(products.some((p) => p.name.includes('NRPG'))).toBe(true); // the case the rule exists for
    const bad = products.flatMap((p) =>
      [titleWithBrandLabel(p.name, 'NRPG Store'), titleWithBrandLabel(p.name, 'NRPG Store', ' — ')]
        .filter((t) => count(t) !== 1)
        .map((t) => `${p.slug}: ${t}`),
    );
    expect(bad).toEqual([]);
  });

  it('socialTitle adds the brand once and never twice', () => {
    expect(socialTitle('Flood Restoration Services Australia')).toBe('Flood Restoration Services Australia | NRPG');
    expect(socialTitle('About NRPG | Platform')).toBe('About NRPG | Platform');
    // Any case counts as the brand; a longer word that contains it does not.
    expect(socialTitle('Nrpg guide')).toBe('Nrpg guide');
    expect(socialTitle('INRPG Solutions')).toBe('INRPG Solutions | NRPG');
    expect(titleWithBrandLabel('INRPG Solutions', 'NRPG Verified Contractor')).toBe('INRPG Solutions | NRPG Verified Contractor');
    expect(titleWithBrandLabel('nrpg Builders', 'NRPG Verified Contractor')).toBe('nrpg Builders | Verified Contractor');
  });

  it('service and category helpers brand their share cards exactly once', () => {
    const count = (t: unknown) => String(t).split('NRPG').length - 1;
    const category = generateCategoryMetadata({
      title: 'Water Damage Restoration Services Australia', description: 'd', keywords: [], slug: 'water-damage', categoryName: 'Water Damage',
    } as Parameters<typeof generateCategoryMetadata>[0]);
    const service = generateServiceMetadata({
      title: 'Black Mould Removal', description: 'd', keywords: [], slug: 'black-mould-removal',
    } as unknown as Parameters<typeof generateServiceMetadata>[0]);
    for (const meta of [category, service]) {
      expect(count(meta.title)).toBe(0); // the root template brands the browser title
      expect(count(meta.openGraph?.title)).toBe(1);
      expect(count(meta.twitter?.title)).toBe(1);
    }
  });

  it('generated city, service and location titles do not contain NRPG', () => {
    const generated = [
      generateCityServicePageData('sydney', 'water-damage')?.metaTitle,
      generateCityServicePageData('parramatta', 'water-damage')?.metaTitle,
      ...pageGenerator.generateServicePages().map((p) => p.metaTitle),
      ...pageGenerator.generateLocationPages().map((p) => p.metaTitle),
      ...pageGenerator.generateServiceLocationPages().map((p) => p.metaTitle),
    ];
    expect(generated.length).toBeGreaterThan(10);
    expect(generated.every((t) => typeof t === 'string' && t.length > 0)).toBe(true);
    expect(generated.filter((t) => BRAND.test(String(t)))).toEqual([]);
  });
});
