import { expect, test } from '@playwright/test'

test.describe('shell de la app', () => {
  test('muestra sidebar, estado vacío y preflight', async ({ page }) => {
    await page.goto('/')

    await expect(page.getByRole('heading', { name: 'Revisa una PR como un tour guiado' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Pendientes de review' })).toBeVisible()
    await expect(page.getByText('Sin PRs pendientes')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Entorno' })).toBeVisible()
    await expect(page.getByText('OpenCode', { exact: true })).toBeVisible()
  })

  test('con datos de ejemplo abre una PR con pestañas', async ({ page }) => {
    await page.goto('/?fixtures')

    const rows = page.locator('aside li button')
    await expect(rows).toHaveCount(2)

    await expect(page.getByRole('heading', { name: /Cachear diffs por headSha/ })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Guía' })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Archivos' })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Conversación' })).toBeVisible()

    await page.getByRole('tab', { name: 'Archivos' }).click()
    await expect(page.getByText('Aún no hay archivos cargados')).toBeVisible()

    await rows.nth(1).click()
    await expect(page.getByRole('heading', { name: /Parsear archivos renombrados/ })).toBeVisible()
  })

  test('la ayuda de atajos se abre con ? y se cierra con Escape', async ({ page }) => {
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
