import { expect, test, type Page } from '@playwright/test'
import { mockGuide, mockPrDetail, mockPrList } from './fixtures'

function sseBody(events: unknown[]): string {
  return events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('')
}

async function mockApi(page: Page, options: { guideEvents?: unknown[] } = {}) {
  const guideEvents = options.guideEvents ?? [
    { type: 'phase', phase: 'preparing', message: 'Obteniendo metadatos y diff de la PR…' },
    { type: 'phase', phase: 'running', message: 'Generando guía con OpenCode en modo solo lectura…' },
    { type: 'progress', message: 'Herramienta read: src/cache.ts' },
    { type: 'guide', guide: mockGuide },
    { type: 'phase', phase: 'done', message: 'Guía lista.' }
  ]

  await page.route('**/api/prs', route => route.fulfill({ json: { prs: mockPrList } }))
  await page.route('**/api/pr/**', (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/guide')) {
      return route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/event-stream; charset=utf-8' },
        body: sseBody(guideEvents)
      })
    }
    return route.fulfill({ json: mockPrDetail })
  })
}

test.describe('guía y tour', () => {
  test('genera la guía, navega con teclado, persiste al recargar y abre archivos', async ({ page }) => {
    await mockApi(page)
    await page.goto('/pr/128?repo=acme%2Fdemo')

    await page.getByRole('tab', { name: 'Guía' }).click()
    await expect(page.getByText('Sin guía todavía')).toBeVisible()
    await page.getByRole('button', { name: 'Escribir guía' }).click()

    // Primera parada
    await expect(page.getByRole('heading', { name: 'TTL de la caché' })).toBeVisible()
    await expect(page.getByText('Requiere atención')).toBeVisible()
    await expect(page.getByText('Requiere atención')).toBeVisible()
    await expect(page.getByText('const ttl = 60000')).toBeVisible()
    await expect(page.getByText('Para esta PR')).toBeHidden()
    await expect(page.getByText('¿60 segundos es un TTL razonable para todas las PRs?')).toBeVisible()
    await expect(page.getByText('La clave de caché incluye el headSha')).toBeVisible()
    await expect(page.getByText('1 de 2 paradas visitadas')).toBeVisible()

    // Tests de la PR junto al extracto
    await expect(page.getByText('tests/cache.test.ts')).toBeVisible()
    await expect(page.getByText('usa un TTL de 60s', { exact: true })).toBeVisible()
    await expect(page.getByText('expect(ttl).toBe(60000)')).toBeVisible()
    await expect(page.getByText('Comprueba que el TTL de la caché es de 60 s.')).toBeVisible()
    await expect(page.getByText('Agente', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /Tests visibles/ })).toHaveAttribute('aria-pressed', 'true')

    // Tecla T muestra/oculta el panel de tests
    await page.keyboard.press('t')
    await expect(page.getByText('usa un TTL de 60s', { exact: true })).toBeHidden()
    await expect(page.getByRole('button', { name: /Tests ocultos/ })).toHaveAttribute('aria-pressed', 'false')
    await page.keyboard.press('t')
    await expect(page.getByText('usa un TTL de 60s', { exact: true })).toBeVisible()

    // Teclado → / J
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('heading', { name: 'Archivo nuevo' })).toBeVisible()
    await expect(page.getByText('export const y = 2')).toBeVisible()
    await expect(page.getByText('Sin tests en esta PR para este bloque')).toBeVisible()
    await expect(page.getByText('2 de 2 paradas visitadas')).toBeVisible()

    // Recargar conserva guía y posición (IndexedDB)
    await page.reload()
    await page.getByRole('tab', { name: 'Guía' }).click()
    await expect(page.getByRole('heading', { name: 'Archivo nuevo' })).toBeVisible()
    await expect(page.getByText('2 de 2 paradas visitadas')).toBeVisible()

    // ← / K vuelve atrás
    await page.keyboard.press('k')
    await expect(page.getByRole('heading', { name: 'TTL de la caché' })).toBeVisible()

    // "Abrir archivo" salta a Archivos con el archivo seleccionado
    await page.getByRole('button', { name: 'Abrir archivo' }).first().click()
    await expect(page.getByRole('tab', { name: 'Archivos' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('tabpanel', { name: 'Archivos' }).getByText('const ttl = 60000')).toBeVisible()

    // Un test del panel se abre en Archivos
    await page.getByRole('tab', { name: 'Guía' }).click()
    await expect(page.getByRole('heading', { name: 'TTL de la caché' })).toBeVisible()
    await page.getByRole('button', { name: 'Abrir tests/cache.test.ts en Archivos' }).click()
    await expect(page.getByRole('tab', { name: 'Archivos' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('tabpanel', { name: 'Archivos' }).getByText('expect(ttl).toBe(60000)')).toBeVisible()
  })

  test('muestra el error si la generación falla y permite reintentar', async ({ page }) => {
    await mockApi(page, {
      guideEvents: [
        { type: 'phase', phase: 'running', message: 'Generando guía con OpenCode en modo solo lectura…' },
        {
          type: 'error',
          message: 'La guía no contiene extractos válidos del diff (rutas y rangos dentro de hunks).',
          code: 'guide-invalid'
        }
      ]
    })
    await page.goto('/pr/128?repo=acme%2Fdemo')
    await page.getByRole('tab', { name: 'Guía' }).click()
    await page.getByRole('button', { name: 'Escribir guía' }).click()

    await expect(page.getByText('No se pudo generar la guía')).toBeVisible()
    await expect(page.getByText(/no contiene extractos válidos/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible()
    // La UI sigue usable: se puede cambiar de pestaña
    await page.getByRole('tab', { name: 'Archivos' }).click()
    await expect(page.getByRole('tabpanel', { name: 'Archivos' }).getByText('const ttl = 60000')).toBeVisible()
  })
})

test('muestra aviso de guía desactualizada si cambia el headSha', async ({ page }) => {
  await mockApi(page, {
    guideEvents: [
      { type: 'guide', guide: { ...mockGuide, headSha: 'e'.repeat(40) } },
      { type: 'phase', phase: 'done', message: 'Guía lista.' }
    ]
  })
  await page.goto('/pr/128?repo=acme%2Fdemo')
  await page.getByRole('tab', { name: 'Guía' }).click()
  await page.getByRole('button', { name: 'Escribir guía' }).click()

  await expect(page.getByText(/La PR cambió desde que se generó esta guía/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Regenerar guía' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'TTL de la caché' })).toBeVisible()
})
