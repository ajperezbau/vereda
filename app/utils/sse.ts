/**
 * Lee un stream SSE (`text/event-stream`) de una respuesta `fetch` y va
 * emitiendo los `data:` como JSON parseado. Ignora comentarios y heartbeats.
 */
export async function* readSseEvents(response: Response): AsyncGenerator<unknown> {
  const body = response.body
  if (!body) return
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  const parseBlock = (block: string): unknown | null => {
    const dataLines = block
      .split('\n')
      .filter(line => line.startsWith('data:'))
      .map(line => line.slice(5).trimStart())
    if (dataLines.length === 0) return null
    const payload = dataLines.join('\n')
    if (!payload) return null
    try {
      return JSON.parse(payload)
    } catch {
      return null
    }
  }

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let separator: number
      while ((separator = buffer.indexOf('\n\n')) !== -1) {
        const block = buffer.slice(0, separator).replace(/\r/g, '')
        buffer = buffer.slice(separator + 2)
        const parsed = parseBlock(block)
        if (parsed !== null) yield parsed
      }
    }
    const tail = buffer.replace(/\r/g, '').trim()
    if (tail) {
      const parsed = parseBlock(tail)
      if (parsed !== null) yield parsed
    }
  } finally {
    reader.releaseLock()
  }
}
