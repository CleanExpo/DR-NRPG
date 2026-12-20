/**
 * @jest-environment node
 */
import { HumanMessage } from '@langchain/core/messages'
import { AnthropicProvider } from '@/lib/agents/providers/anthropic-provider'
import { messageText } from '@/lib/ai/message-text'

// Pairing round 1 on PR 327: the default Claude model rejects a non-default
// temperature, and it replies with thinking blocks before the text. This test drives
// the real provider and the real @langchain/anthropic client against a fake fetch, so
// it fails if the provider throws before sending, sends a temperature, or the answer
// text is lost.

function sse(events: Array<Record<string, unknown>>): string {
  return events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('')
}

const REPLY = sse([
  {
    type: 'message_start',
    message: {
      id: 'msg_test',
      type: 'message',
      role: 'assistant',
      model: 'claude-sonnet-5-5',
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: { input_tokens: 5, output_tokens: 1 },
    },
  },
  { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'The user greets me.' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'sig' } },
  { type: 'content_block_stop', index: 0 },
  { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'HEL' } },
  { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'LO' } },
  { type: 'content_block_stop', index: 1 },
  { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 9 } },
  { type: 'message_stop' },
])

describe('AnthropicProvider default request', () => {
  const realFetch = globalThis.fetch
  const savedModel = process.env.AGENT_DEFAULT_MODEL
  let bodies: Array<Record<string, unknown>>

  beforeEach(() => {
    delete process.env.AGENT_DEFAULT_MODEL
    bodies = []
    globalThis.fetch = jest.fn(async (_url: unknown, init?: { body?: unknown }) => {
      bodies.push(JSON.parse(String(init?.body ?? '{}')))
      return new Response(REPLY, { status: 200, headers: { 'content-type': 'text/event-stream' } })
    }) as unknown as typeof fetch
  })

  afterEach(() => {
    globalThis.fetch = realFetch
    if (savedModel === undefined) delete process.env.AGENT_DEFAULT_MODEL
    else process.env.AGENT_DEFAULT_MODEL = savedModel
  })

  it('sends one request with no temperature and returns the text of a thinking-plus-text reply', async () => {
    const provider = new AnthropicProvider({ apiKey: 'test-key-not-real' })
    const reply = await provider.getModel().invoke([new HumanMessage('Hi')])

    expect(bodies).toHaveLength(1)
    expect(bodies[0].model).toBe('claude-sonnet-5-5')
    expect(bodies[0]).not.toHaveProperty('temperature')
    expect(messageText(reply)).toBe('HELLO')
  })

  it('streams only the answer text, chunk by chunk', async () => {
    const provider = new AnthropicProvider({ apiKey: 'test-key-not-real' })
    let streamed = ''
    for await (const chunk of await provider.getModel().stream([new HumanMessage('Hi')])) {
      streamed += messageText(chunk)
    }
    expect(bodies).toHaveLength(1)
    expect(bodies[0]).not.toHaveProperty('temperature')
    expect(streamed).toBe('HELLO')
  })
})

describe('messageText', () => {
  it('reads string content, text blocks, and nothing else', () => {
    expect(messageText({ content: 'plain' })).toBe('plain')
    expect(
      messageText({
        content: [
          { type: 'thinking', thinking: 'x' },
          { type: 'text', text: 'A' },
          { type: 'text', text: 'B' },
        ],
      })
    ).toBe('AB')
    expect(messageText({ content: [{ type: 'tool_use', input: {} }] })).toBe('')
    expect(messageText(undefined)).toBe('')
  })
})
