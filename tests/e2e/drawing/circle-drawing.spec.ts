import type { Page } from '@playwright/test';
import { expect, fixtureProject, openApp, test } from '../fixtures';

async function addCircle(page: Page, center: string, radius: string, name?: string) {
  await page.getByTestId('draw-circle-btn').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  if (name) await dialog.getByRole('textbox', { name: 'Circle Name', exact: true }).fill(name);
  await dialog.locator('.v-select__menu-icon').click();
  await page
    .getByRole('listbox', { name: 'Center', exact: true })
    .getByRole('option', { name: new RegExp(`^${center} `) })
    .click();
  await dialog.getByRole('spinbutton', { name: 'Radius (km)', exact: true }).fill(radius);
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dialog).not.toBeVisible();
}

test.describe('Circle Drawing', () => {
  test('creates circles named after their center point or with a custom name', async ({
    page,
    blankProject,
  }) => {
    const names = page.locator('[data-layer-type="circle"] .layer-item-name');
    await addCircle(page, 'Paris', '5');
    await expect(names).toHaveText(['Circle Paris']);
    await addCircle(page, 'London', '10', 'Paris Search Area');
    await expect(names.filter({ hasText: 'Paris Search Area' })).toBeVisible();
    await expect(names).toHaveCount(2);
  });

  test('deletes a circle', async ({ page }) => {
    const project = fixtureProject();
    project.data.circles = [
      { id: 'circle', name: 'Search area', center: { lat: 48.8566, lon: 2.3522 }, radius: 5 },
    ];
    await openApp(page, { projects: [project] });
    const row = page.locator('[data-layer-id="circle"]');
    await expect(row).toBeVisible();
    page.once('dialog', (dialog) => dialog.accept());
    await row.locator('.layer-item-actions button').click();
    await page.getByText('Delete', { exact: true }).click();
    await expect(page.locator('[data-layer-type="circle"]')).toHaveCount(0);
    await expect(page.locator('[data-layer-type="point"]')).toHaveCount(3);
  });

  test('should validate required fields', async ({ page, blankProject }) => {
    // Open circle modal
    await page.getByTestId('draw-circle-btn').click();
    await page.waitForSelector('text=Create Circle');

    // Try to submit without filling fields
    await page.click('button:has-text("Add")');

    // Modal should still be open (validation failed)
    await expect(page.locator('text=Create Circle')).toBeVisible();
  });
});
