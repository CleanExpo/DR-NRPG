import { readdirSync, readFileSync, statSync } from 'fs'
import { join, relative, resolve } from 'path'

// UNI model audit 19/12/2026, widened 20/12/2026 (pairing round 1). A model ID the
// vendor has shut down fails every request that names it.
// Sources:
//   Anthropic (read 19/12/2026): https://platform.claude.com/docs/en/about-claude/models/overview
//     (Claude Opus 4 / 4.1, Sonnet 4 / 4.5 and all Claude 3 models retired)
//   Vertex (read 19/12/2026): https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/model-versions
//     (gemini-1.x and gemini-2.0-* retired; gemini-2.5-flash / -pro retired 20/10/2026)
//   Gemini API deprecations (read 20/12/2026): https://ai.google.dev/gemini-api/docs/deprecations
//     (gemini-3-pro-image-preview and gemini-3.1-flash-image-preview shut down 25/06/2026,
//      every veo-* model deprecated, imagen-3.0 / imagen-4.0 shut down, gemini-4-argon 15/12/2026)
const RETIRED: RegExp[] = [
  /\bgemini-pro(?:-vision)?(?![\w.-])/,
  /\bgemini-1\.[05][\w.-]*/,
  /\bgemini-2\.0-[\w-]+/,
  /\bgemini-2\.5-(?:flash|pro)(?![\w.-])/,
  /\bgemini-3-pro-image-preview\b/,
  /\bgemini-3\.1-flash-image-preview\b/,
  /\bgemini-4-argon\b/,
  /\bveo-\d[\w.-]*/,
  /\bimagen-\d[\w.-]*/,
  /\bclaude-3[-.][\w.-]+/,
  /\bclaude-(?:opus-4|opus-4-1|sonnet-4|sonnet-4-5)(?:-20\d{6})?(?![\w.-])/,
]

// Lines that choose the model a request is sent to. Price tables keyed by old IDs send
// nothing, so they are not matched.
const MODEL_LINE =
  /(\bmodel(?:Name)?\s*[:=]|[A-Z_]*MODEL[A-Z_]*\s*[:=]|getGenerativeModel|\/models\/|return\s+['"])/

// Lines that still send a shut-down ID because the replacement needs new request code,
// not a rename. Tracked in DR-1056; remove each entry when its line is fixed. A stale
// entry (the line no longer matches) fails the test, so this list cannot rot.
const KNOWN_PENDING: Record<string, RegExp> = {
  'apps/web/lib/services/gemini-video.service.ts': /veo-3\.1-generate-preview/,
  'apps/web/src/lib/ai/image.service.ts': /imagen-3\.0-generate-002/,
  // Placeholder: generateVideo() always throws 'not yet implemented' after this call.
  'apps/web/lib/training/content-generator.ts': /^veo-3$/,
  'scripts/generate-gemini-videos.js': /veo-3\.1-generate-preview/,
}

const web = resolve(__dirname, '../..')
const repo = resolve(web, '../..')
const SKIP_DIRS = new Set(['node_modules', '.next', 'dist', 'build', 'coverage', '.git', '__tests__', '.turbo'])
const EXT = /\.(?:[cm]?[jt]sx?|py)$|\.env\.example$/

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue
    const path = join(dir, name)
    const st = statSync(path)
    if (st.isDirectory()) walk(path, out)
    else if (EXT.test(name) && !/\.(test|spec)\.[jt]sx?$/.test(name)) out.push(path)
  }
  return out
}

function findRetired(text: string): string[] {
  return text
    .split('\n')
    .filter((line) => MODEL_LINE.test(line))
    .flatMap((line) => RETIRED.map((re) => line.match(re)?.[0]).filter((m): m is string => !!m))
}

const FILES = [...walk(join(repo, 'apps')), ...walk(join(repo, 'scripts'))]

describe('retired model IDs', () => {
  it('scans the whole of apps and scripts', () => {
    const rel = FILES.map((f) => relative(repo, f))
    expect(rel).toContain('apps/web/lib/agents/providers/anthropic-provider.ts')
    expect(rel).toContain('apps/web/lib/ai/design-generator.service.ts')
    expect(rel).toContain('scripts/generate-training-images.ts')
  })

  it('flags a retired ID on a model line and ignores a price-table key', () => {
    expect(findRetired("  model: 'gemini-3-pro-image-preview',")).toEqual(['gemini-3-pro-image-preview'])
    expect(findRetired("const IMAGEN_MODEL = 'imagen-3.0-generate-002'")).toEqual(['imagen-3.0-generate-002'])
    expect(findRetired("  'claude-sonnet-4-20250514': { input: 3.0, output: 15.0 },")).toEqual([])
  })

  it('no file sends a retired model ID, apart from the DR-1056 pending lines', () => {
    const offenders: string[] = []
    for (const file of FILES) {
      const rel = relative(repo, file)
      const found = findRetired(readFileSync(file, 'utf8'))
      const pending = KNOWN_PENDING[rel]
      const rest = pending ? found.filter((id) => !pending.test(id)) : found
      if (rest.length) offenders.push(`${rel}: ${rest.join(', ')}`)
    }
    expect(offenders).toEqual([])
  })

  it.each(Object.entries(KNOWN_PENDING))('pending entry %s still matches its line', (rel, re) => {
    expect(findRetired(readFileSync(join(repo, rel), 'utf8')).some((id) => re.test(id))).toBe(true)
  })
})
