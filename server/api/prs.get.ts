import { prListResultSchema } from '../../shared/schema'
import { searchPendingPrs } from '../utils/gh'
import { toHttpError } from '../utils/http'

export default defineEventHandler(async () => {
  try {
    const prs = await searchPendingPrs()
    return prListResultSchema.parse({ prs })
  } catch (error) {
    throw toHttpError(error)
  }
})
