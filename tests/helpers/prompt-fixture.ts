import { parseUnifiedDiff } from '../../shared/diff'
import { prDetailMetaSchema } from '../../shared/schema'
import type { GuidePromptInput } from '../../server/utils/prompt'

export const SAMPLE_RAW_DIFF = `diff --git a/src/a.ts b/src/a.ts
index 1111111..2222222 100644
--- a/src/a.ts
+++ b/src/a.ts
@@ -1,3 +1,4 @@
 const a = 1
-const b = 2
+const b = 3
+const c = 4
 export default a
`

export function samplePromptInput(): GuidePromptInput {
  return {
    pr: prDetailMetaSchema.parse({
      number: 42,
      title: 'Cambiar cálculo de b',
      repo: 'acme/demo',
      author: { login: 'lucia-m', name: 'Lucía M.' },
      headRefName: 'feat/b',
      baseRefName: 'main',
      state: 'OPEN',
      url: 'https://github.com/acme/demo/pull/42',
      body: 'Ajusta el valor de b y añade c.',
      updatedAt: '2026-12-30T10:00:00Z'
    }),
    headSha: 'abcdef1234567890abcdef1234567890abcdef12',
    diff: parseUnifiedDiff(SAMPLE_RAW_DIFF),
    rawDiff: SAMPLE_RAW_DIFF,
    commits: [{ oid: 'abcdef1234567890', message: 'feat: calcular b', authorLogin: 'lucia-m' }],
    threads: [{
      id: 'PRRT_1',
      isResolved: false,
      isOutdated: false,
      path: 'src/a.ts',
      line: 2,
      side: 'RIGHT',
      comments: [{ id: 'c1', author: { login: 'tomas' }, body: '¿Por qué cambia b?', createdAt: '2026-12-30T09:00:00Z' }]
    }]
  }
}
