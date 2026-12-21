import type { Page } from '@playwright/test';
import { expect, fixtureProject, openApp, test } from '../fixtures';

const lineName = 'North segment';

// A meridian segment 0.01° long (1.11 km) starting at the fixture's Paris point.
async function openSegmentProject(page: Page) {
  const project = fixtureProject();
  project.data.lineSegments = [
    {
      id: 'segment',
      name: lineName,
      mode: 'coordinate',
      center: { lat: 48.8566, lon: 2.3522 },
      endpoint: { lat: 48.8666, lon: 2.3522 },
    },
  ];
  await openApp(page, { projects: [project] });
}

async function openAddPointModal(page: Page) {
  await page.locator('[data-layer-id="segment"] .layer-item-actions button').click();
  await page.getByText('Add Point On', { exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

test('adds a named midpoint on a line, measured from its start or end', async ({ page }) => {
  await openSegmentProject(page);
  const dialog = await openAddPointModal(page);
  const name = dialog.getByRole('textbox', { name: 'Point Name', exact: true });
  const distanceFrom = dialog.locator('.v-select__selection');
  const distance = dialog.getByRole('spinbutton', { name: 'Distance (km)', exact: true });
  await expect(name).toHaveValue('');
  await expect(distanceFrom).toContainText('Start');

  await dialog.locator('.v-select').click();
  await page.locator('.v-select__content .v-list-item').filter({ hasText: 'End' }).click();
  await expect(distanceFrom).toContainText('End');

  // The midpoint is measured from the start again.
  await dialog.getByRole('button', { name: 'Midpoint', exact: true }).click();
  await expect(distanceFrom).toContainText('Start');
  await expect(name).toHaveValue(`Midpoint of ${lineName}`);
  await expect.poll(async () => Number(await distance.inputValue())).toBeCloseTo(0.556, 2);

  await dialog.getByRole('button', { name: 'Add Point', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.locator('.v-snackbar').filter({ hasText: 'Point added successfully' })
  ).toBeVisible();
  await expect(page.locator('[data-layer-type="point"]')).toHaveCount(4);
  await expect(
    page.locator('[data-layer-type="point"]').filter({ hasText: `Midpoint of ${lineName}` })
  ).toBeVisible();
});

test('the add point dialog closes with Cancel or Escape', async ({ page }) => {
  await openSegmentProject(page);
  let dialog = await openAddPointModal(page);
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).not.toBeVisible();

  dialog = await openAddPointModal(page);
  await dialog.getByRole('textbox', { name: 'Point Name', exact: true }).press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(page.locator('[data-layer-type="point"]')).toHaveCount(3);
});
