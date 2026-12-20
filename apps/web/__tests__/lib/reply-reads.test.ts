import { readdirSync, readFileSync, statSync } from 'fs'
import { join, relative, resolve } from 'path'

// DR-1056 (pairing round 2, 20/12/2026). Newer Claude models think by default, so a
// reply's `content` can be a list of blocks (thinking, then text) instead of a string.
// Code that reads `content` only when it is a string silently gets '' or a fallback.
// PR #327 moved every caller to the one owner, lib/ai/message-text.ts messageText().
// This test stops a string-only read from coming back. Read a reply with
// messageText(reply), never with `typeof reply.content === 'string'` or
// `reply.content as string`.

const STRING_ONLY_READ: RegExp[] = [
  // typeof response.content === 'string', typeof chunk?.content == "string"
  /typeof\s+[\w$.?[\]]+?\??\.content\s*===?\s*['"`]string['"`]/,
  // 'string' === typeof response.content
  /['"`]string['"`]\s*===?\s*typeof\s+[\w$.?[\]]+?\??\.content\b/,
  // msg.content as string
  /\.content\s+as\s+string\b/,
]

const web = resolve(__dirname, '../..')
const ROOTS = ['app', 'lib', 'src'].map((dir) => join(web, dir))
const SKIP_DIRS = new Set(['node_modules', '.next', 'dist', 'build', 'coverage', '__tests__'])
const EXT = /\.[cm]?[jt]sx?$/

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path, out)
    else if (EXT.test(name) && !/\.(test|spec)\.[jt]sx?$/.test(name)) out.push(path)
  }
  return out
}

function stringOnlyReads(text: string): number[] {
  const lines: number[] = []
  text.split('\n').forEach((line, i) => {
    if (STRING_ONLY_READ.some((re) => re.test(line))) lines.push(i + 1)
  })
  return lines
}

describe('model replies are read through messageText()', () => {
  // Positive control: every form PR #327 removed must be caught, so this test can fail.
  it.each([
    "const content = typeof response.content === 'string' ? response.content : '';",
    "const content = typeof chunk.content === 'string' ? chunk.content : '';",
    "return typeof response.content === 'string'",
    'if (typeof result?.content == "string") {',
    "if ('string' === typeof reply.content) {",
    "this.addConversationTurn('ai', msg.content as string);",
  ])('flags a string-only read: %s', (line) => {
    expect(stringOnlyReads(line)).toEqual([1])
  })

  it.each([
    'const content = messageText(response)',
    "if (typeof content === 'string') return content",
    "if (typeof block.text === 'string') return block.text",
  ])('does not flag: %s', (line) => {
    expect(stringOnlyReads(line)).toEqual([])
  })

  it('finds no string-only read under apps/web/app, lib or src', () => {
    const files = ROOTS.flatMap((root) => walk(root))
    expect(files.length).toBeGreaterThan(100)
    const hits = files.flatMap((file) =>
      stringOnlyReads(readFileSync(file, 'utf8')).map((line) => `${relative(web, file)}:${line}`),
    )
    expect(hits).toEqual([])
  })
})
