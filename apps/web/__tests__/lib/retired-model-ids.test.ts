import { readdirSync, readFileSync } from 'fs'
import { join, resolve } from 'path'

// UNI model audit 19/12/2026. A model ID the vendor has shut down fails every request
// that names it. These files choose the model a request is sent to.
// Sources, read 19/12/2026:
//   Anthropic: https://platform.claude.com/docs/en/about-claude/models/overview
//     (Claude Opus 4 / 4.1, Sonnet 4 / 4.5 and all Claude 3 models retired)
//   Vertex: https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/model-versions
//     (gemini-1.x and gemini-2.0-* retired; gemini-2.5-flash / -pro retired 20/10/2026)
//   Gemini API: https://ai.google.dev/gemini-api/docs/models (gemini-2.5-flash deprecated)
const RETIRED: RegExp[] = [
  /\bgemini-pro(?:-vision)?(?![\w.-])/,
  /\bgemini-1\.[05][\w.-]*/,
  /\bgemini-2\.0-[\w-]+/,
  /\bgemini-2\.5-(?:flash|pro)(?![\w.-])/,
  /\bclaude-3[-.][\w.-]+/,
  /\bclaude-(?:opus-4|opus-4-1|sonnet-4|sonnet-4-5)(?:-20\d{6})?(?![\w.-])/,
]

// Cost tables keyed by old IDs price past usage and send nothing, so only the lines
// that pick a model are checked in the two provider files.
const MODEL_LINE = /(model\s*[:=]|MODEL_NAME\s*=|DEFAULT_MODEL|return\s+'|\/v1beta\/models\/)/

const web = resolve(__dirname, '../..')
const repo = resolve(web, '../..')
const agentsDir = join(web, 'src/lib/agents')
const FILES = [
  ...readdirSync(agentsDir).filter((f) => f.endsWith('.ts')).map((f) => join(agentsDir, f)),
  join(web, 'lib/agents/providers/anthropic-provider.ts'),
  join(web, 'lib/agents/providers/vertex-ai-provider.ts'),
  join(web, 'lib/ai/ab-test-variant-generator.ts'),
  join(web, 'lib/ai/gemini-content-generator.ts'),
  join(web, 'lib/ai/schema-content-generator.ts'),
  join(web, 'lib/content/ai-content-generator.ts'),
  join(web, 'src/lib/ai/translation.service.ts'),
  join(web, '.env.example'),
  join(repo, 'apps/backend/src/config/settings.py'),
  join(repo, 'scripts/generate-contractor-portraits.js'),
  join(repo, 'scripts/generate-network-map.js'),
  join(repo, 'scripts/compiled/lib/services/gemini-image.service.js'),
]

describe('retired model IDs', () => {
  it.each(FILES)('%s sends no retired model ID', (file) => {
    const found = readFileSync(file, 'utf8')
      .split('\n')
      .filter((line) => MODEL_LINE.test(line))
      .flatMap((line) => RETIRED.map((re) => line.match(re)?.[0]).filter(Boolean))
    expect(found).toEqual([])
  })
})
