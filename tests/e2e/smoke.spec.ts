import { expect, test, type Page } from '@playwright/test'
import { mockPrDetail, mockPrList } from './fixtures'

async function mockApi(page: Page) {
  await page.route('**/api/prs', route => route.fulfill({ json: { prs: mockPrList } }))
  await page.route('**/api/pr/**', route => route.fulfill({ json: mockPrDetail }))
}

test.describe('shell de la app', () => {
  test('muestra sidebar con PRs, estado vacío de home y preflight', async ({ page }) => {
    await mockApi(page)
    await page.goto('/')

    await expect(page.getByRole('heading', { name: 'Revisa una PR como un tour guiado' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Pendientes de review' })).toBeVisible()
    await expect(page.locator('aside li button')).toHaveCount(2)
    await expect(page.getByRole('heading', { name: 'Entorno' })).toBeVisible()
    await expect(page.getByText('OpenCode', { exact: true })).toBeVisible()
  })

  test('abre una PR de la lista y muestra archivos, diff e hilos', async ({ page }) => {
    await mockApi(page)
    await page.goto('/')

    await page.locator('aside li button').first().click()
    await expect(page).toHaveURL(/\/pr\/128\?repo=acme%2Fdemo/)

    await expect(page.getByRole('heading', { name: /Cachear diffs por headSha/ })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Guía' })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Archivos' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('tab', { name: 'Conversación' })).toBeVisible()

    // Árbol y diff del primer archivo
    const filesPanel = page.getByRole('tabpanel', { name: 'Archivos' })
    await expect(filesPanel.getByText('+7')).toBeVisible()
    await expect(filesPanel.getByText('const ttl = 60000')).toBeVisible()
    await expect(filesPanel.getByText('const ttl = 1000')).toBeVisible()
    await expect(filesPanel.getByText('¿Este TTL de 60s es intencional?')).toBeVisible()
    await expect(page.getByText('1 check pendiente')).toBeVisible()

    // Cambiar de archivo en el árbol
    await filesPanel.getByRole('button', { name: /new-file\.ts/ }).click()
    await expect(filesPanel.getByText('export const y = 2')).toBeVisible()
    await expect(filesPanel.getByText('const ttl = 60000')).toBeHidden()

    // Conversación muestra descripción e hilos
    await page.getByRole('tab', { name: 'Conversación' }).click()
    await expect(page.getByText(/Añade una caché de diffs/)).toBeVisible()
    await expect(page.getByText('¿Este TTL de 60s es intencional?')).toBeVisible()
  })

  test('abrir una PR pegando su URL en la sidebar', async ({ page }) => {
    await mockApi(page)
    await page.goto('/')
    await expect(page.locator('aside li button')).toHaveCount(2)

    const input = page.getByLabel('Abrir PR por URL o número')
    await input.fill('https://github.com/acme/demo/pull/128')
    await input.press('Enter')

    await expect(page).toHaveURL(/\/pr\/128\?repo=acme%2Fdemo/)
    await expect(page.getByRole('heading', { name: /Cachear diffs por headSha/ })).toBeVisible()
  })

  test('muestra error y permite reintentar si la PR falla', async ({ page }) => {
    await page.route('**/api/prs', route => route.fulfill({ json: { prs: mockPrList } }))
    let calls = 0
    await page.route('**/api/pr/**', (route) => {
      calls++
      if (calls === 1) {
        return route.fulfill({
          status: 404,
          json: { statusCode: 404, statusMessage: 'No se encontró la PR', message: 'No se encontró la PR', data: { code: 'not-found' } }
        })
      }
      return route.fulfill({ json: mockPrDetail })
    })

    await page.goto('/pr/128?repo=acme%2Fdemo')
    await expect(page.getByText('No se pudo cargar la PR')).toBeVisible()
    await expect(page.getByText('No se encontró la PR')).toBeVisible()
    await page.getByRole('button', { name: 'Reintentar' }).click()
    await expect(page.getByRole('heading', { name: /Cachear diffs por headSha/ })).toBeVisible()
  })

  test('la ayuda de atajos se abre con ? y se cierra con Escape', async ({ page }) => {
    await mockApi(page)
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Revisa una PR como un tour guiado' })).toBeVisible()

    await page.keyboard.press('?')
    const dialog = page.getByRole('dialog', { name: 'Atajos de teclado' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText('Parada siguiente')).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  })
})
