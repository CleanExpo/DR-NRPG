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

const APP_DIR = path.join(__dirname, '..', '..', '..', 'app');
const BRAND = /NRPG/;

type Found = { title: string; hasBrand: boolean };

/** A title breaks the rule if a template-wrapped title names the brand, or an absolute one names it twice. */
function breaksRule(text: string, absolute: boolean): boolean {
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
