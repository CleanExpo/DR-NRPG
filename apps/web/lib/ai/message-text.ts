/**
 * The text of a chat model reply.
 *
 * Newer Claude models think by default, so a reply's `content` can be a list of
 * blocks (thinking, then text) rather than a string. Reading `content` only when it
 * is a string silently turned those replies into ''. Every caller reads the answer
 * through this one function instead.
 */
type ContentBlock = { type?: string; text?: unknown }

export function messageText(message: unknown): string {
  if (!message || typeof message !== 'object') return ''
  const { content } = message as { content?: unknown }
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((block: ContentBlock | string) => {
        if (typeof block === 'string') return block
        if (block && block.type === 'text' && typeof block.text === 'string') return block.text
        return ''
      })
      .join('')
  }
  return ''
}
