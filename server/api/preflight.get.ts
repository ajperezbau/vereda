import { collectPreflight, formatPreflight } from '../utils/preflight'

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const result = await collectPreflight()
  if (query.format === 'text') {
    setResponseHeader(event, 'content-type', 'text/plain; charset=utf-8')
    return formatPreflight(result, query.color === '1')
  }
  return result
})
