import type { Page } from '@playwright/test';
import { expect, fixtureProject, openApp, test } from '../fixtures';

async function choosePoint(page: Page, list: 'Start Point' | 'End Point', name: string) {
  const selects = page.getByRole('dialog').locator('.v-select');
  const select = list === 'Start Point' ? selects.first() : selects.last();
  await select.locator('.v-select__menu-icon').click();
  await page
    .getByRole('listbox', { name: list, exact: true })
    .getByRole('option', { name: new RegExp(`^${name} `) })
    .click();
}

async function addAzimuthLine(page: Page, azimuth: string, distance: string, name?: string) {
  await page.getByTestId('advanced-tools-btn').click();
  await page.locator('.construction-menu').getByText('Azimuth Line', { exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  if (name) await dialog.getByRole('textbox', { name: 'Line Name', exact: true }).fill(name);
  await choosePoint(page, 'Start Point', 'Paris');
  await dialog.getByRole('spinbutton', { name: 'Azimuth (degrees)', exact: true }).fill(azimuth);
  await dialog.getByRole('spinbutton', { name: 'Distance (km)', exact: true }).fill(distance);
  await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(dialog).not.toBeVisible();
}

test.describe('Line Drawing', () => {
  test('creates a two-point line with a custom name', async ({ page, blankProject }) => {
    await page.getByTestId('draw-line-btn').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('textbox', { name: 'Line Name', exact: true }).fill('Paris to London');
    await choosePoint(page, 'Start Point', 'Paris');
    await choosePoint(page, 'End Point', 'London');
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(dialog).not.toBeVisible();

    const line = page.locator('[data-layer-type="lineSegment"]');
    await expect(line).toHaveCount(1);
    await expect(line.locator('.layer-item-name')).toHaveText('Paris to London');
    await expect(line.locator('.layer-item-type')).toContainText('coordinate');
  });

  test('creates azimuth lines with a generated or a custom name', async ({
    page,
    blankProject,
  }) => {
    const names = page.locator('[data-layer-type="lineSegment"] .layer-item-name');
    await addAzimuthLine(page, '45', '100');
    await expect(names.filter({ hasText: 'From Paris at 45' })).toBeVisible();
    await addAzimuthLine(page, '45', '50', 'Northeast Path');
    await expect(names.filter({ hasText: 'Northeast Path' })).toBeVisible();
    await expect(names).toHaveCount(2);
  });

  test('deletes a line', async ({ page }) => {
    const project = fixtureProject();
    project.data.lineSegments = [
      {
        id: 'line',
        name: 'Paris to London',
        mode: 'coordinate',
        center: { lat: 48.8566, lon: 2.3522 },
        endpoint: { lat: 51.5074, lon: -0.1278 },
      },
    ];
    await openApp(page, { projects: [project] });
    const row = page.locator('[data-layer-id="line"]');
    await expect(row).toBeVisible();
    page.once('dialog', (dialog) => dialog.accept());
    await row.locator('.layer-item-actions button').click();
    await page.getByText('Delete', { exact: true }).click();
    // The fixture's three points remain.
    await expect(page.locator('.layer-item')).toHaveCount(3);
  });
});
